import { describe, expect, it } from "vitest";
import { filterOptions, filterToQuery, parseFilter } from "@/domain/filters";
import { kpis } from "@/domain/metrics";
import { priorityOf } from "@/domain/priority";
import { buildReview } from "@/domain/review";
import { dataset } from "./fixtures";

const { records, months } = dataset();
const options = filterOptions(records, months);
const review = (params: Record<string, string>) => buildReview(records, months, parseFilter(params, options));

describe("filters", () => {
  it("defaults to the latest month and the whole programme", () => {
    expect(parseFilter({}, options)).toEqual({ month: "2025-09", district: null, block: null, grade: null, subject: null });
  });

  it("drops unknown values instead of failing", () => {
    expect(parseFilter({ month: "2030-01", district: "Nowhere", grade: "9", subject: "art" }, options)).toEqual({
      month: "2025-09",
      district: null,
      block: null,
      grade: null,
      subject: null,
    });
  });

  it("infers the district from a block and rejects a block from another district", () => {
    expect(parseFilter({ block: "District S - Block 007" }, options).district).toBe("District S");
    expect(parseFilter({ district: "District T", block: "District S - Block 007" }, options).block).toBeNull();
  });

  it("round-trips through the query string", () => {
    const f = parseFilter({ month: "2025-08", district: "District S", grade: "7", subject: "math" }, options);
    const q = Object.fromEntries(new URLSearchParams(filterToQuery(f, "2025-09")));
    expect(parseFilter(q, options)).toEqual(f);
  });

  it("orders districts naturally", () => {
    expect(options.districts.slice(0, 3)).toEqual(["District A", "District B", "District C"]);
    expect(options.districts.indexOf("District Z")).toBeLessThan(options.districts.indexOf("District AA"));
  });
});

describe("priority ranking", () => {
  it("ranks large, multi-gap, declining blocks first, not the one-school blocks at 0%", () => {
    const rows = options.districts.flatMap((d) => review({ district: d }).children);
    const ranked = rows.filter((r) => !r.priority.smallSample).sort((a, b) => b.priority.score - a.priority.score);
    // M/009: below target on all three indicators and falling. S/007: 23 schools at 29% attendance.
    // AA/002: 100% participation but 16% attendance (likely a data-entry problem worth checking).
    expect(ranked.slice(0, 3).map((r) => r.key)).toEqual(["District M - Block 009", "District S - Block 007", "District AA - Block 002"]);
    // A naive % ranking would put single-school blocks at 0% first.
    const naive = [...rows].sort((a, b) => (a.kpis.attendanceRate ?? 0) - (b.kpis.attendanceRate ?? 0));
    expect(naive[0].kpis.totalSchools).toBe(1);
  });

  it("is zero for an area at or above target on every indicator", () => {
    const k = kpis({ schools: 10, participating: 10, evidence: 8, enrolled: 100, enrolledParticipating: 100, attended: 160, possibleSessions: 200, possibleSessionsParticipating: 200 });
    expect(priorityOf(k).score).toBe(0);
  });

  it("boosts areas that declined since last month", () => {
    const base = { schools: 10, participating: 7, evidence: 7, enrolled: 100, enrolledParticipating: 70, attended: 100, possibleSessions: 200, possibleSessionsParticipating: 140 };
    const steady = priorityOf(kpis(base), kpis(base));
    const falling = priorityOf(kpis(base), kpis({ ...base, participating: 9 }));
    expect(falling.declined).toEqual(["participation"]);
    expect(falling.score).toBeCloseTo(steady.score * 1.5, 6);
  });
});

describe("buildReview", () => {
  it("summarises the programme in September with month-over-month context", () => {
    const r = review({});
    expect(r.level).toBe("programme");
    expect(r.childLevel).toBe("district");
    expect(r.children).toHaveLength(38);
    expect(r.prevMonth).toBe("2025-08");
    expect(r.trend.map((t) => t.month)).toEqual(["2025-07", "2025-08", "2025-09"]);
    expect(r.assessment.status).toBe("Behind"); // attendance 60.6% is the weakest indicator
    expect(r.assessment.weakest).toBe("attendance");
  });

  it("keeps small districts out of the ranked list but watches them", () => {
    const r = review({});
    expect(r.followUp.every((row) => row.kpis.totalSchools >= 5)).toBe(true);
    expect(r.smallSampleWatch.map((row) => row.key)).toContain("District AF");
  });

  it("never lists an area as both leading and needing follow-up, and leading is Behind or better", () => {
    const cases: Record<string, string>[] = [{}, { district: "District S" }, { district: "District T" }];
    for (const params of cases) {
      const r = review(params);
      expect(r.leading.filter((row) => r.followUp.includes(row))).toEqual([]);
      expect(r.leading.every((row) => ["On Track", "Behind"].includes(row.assessment.status))).toBe(true);
    }
  });

  it("drills from district to blocks to schools", () => {
    expect(review({ district: "District S" }).childLevel).toBe("block");
    const block = review({ block: "District S - Block 007" });
    expect(block.childLevel).toBe("school");
    expect(block.children).toHaveLength(23);
    expect(block.kpis.attendanceRate).toBeCloseTo(0.29, 2);
  });

  it("has no previous month in July", () => {
    const r = review({ month: "2025-07" });
    expect(r.prev).toBeNull();
    expect(r.decomposition).toBeNull();
    expect(r.assessment.indicators.every((i) => i.change === null)).toBe(true);
  });

  it("applies grade and subject slices to the whole view", () => {
    const all = review({});
    const g6math = review({ grade: "6", subject: "math" });
    expect(g6math.kpis.possibleSessions).toBeLessThan(all.kpis.possibleSessions);
    expect(g6math.kpis.attendanceRate).toBeCloseTo(0.575, 3);
  });
});
