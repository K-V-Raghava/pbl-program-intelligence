import { describe, expect, it } from "vitest";
import { filterOptions, parseFilter } from "@/domain/filters";
import { buildSummary, schoolListsToCsv, summaryToMarkdown } from "@/domain/summary";
import { dataset } from "./fixtures";

const d = dataset();
const options = filterOptions(d.records, d.months);
const grantInput = { records: d.records, months: d.months, grants: d.grants, finance: d.finance, reports: d.grantReports, evidence: d.evidence };
const summary = (params: Record<string, string> = {}) => buildSummary(d.records, d.months, parseFilter(params, options), grantInput);

describe("monthly review summary", () => {
  it("leads with status, all three indicators and the constraint", () => {
    expect(summary().headline).toBe(
      "Behind. Participation 92.1% (+9.6pp), evidence 75.4% (+14.7pp), attendance 60.6% (+8.5pp). Attendance is the constraint.",
    );
  });

  it("records band crossings as achievements", () => {
    const texts = summary().achievements.map((a) => a.text);
    expect(texts).toContain("Evidence submission moved from Behind to On Track.");
    expect(texts).toContain("Attendance moved from At Risk to Behind.");
  });

  it("splits the attendance change into reach and session parts that add up", () => {
    const line = summary().changes.find((c) => c.text.startsWith("Of the"))!.text;
    expect(line).toBe(
      "Of the +8.5pp attendance change, +6.7pp came from more schools running PBL and +1.8pp from attendance where PBL ran (63.1% → 65.1%).",
    );
  });

  it("builds the school follow-up lists", () => {
    const s = summary();
    expect(s.schoolLists.stopped).toHaveLength(149);
    expect(s.schoolLists.noEvidence).toHaveLength(385);
    expect(s.schoolLists.neverRan).toHaveLength(9);
    expect(s.schoolLists.lowAttendance).toHaveLength(7);
    expect(s.schoolLists.lowAttendance.every((r) => r.ranPbl && (r.attendanceRate ?? 1) < 0.2)).toBe(true);
  });

  it("flags falling areas and the district that slipped a band", () => {
    const risks = summary().risks.map((r) => r.text);
    expect(risks).toContain("1 district slipped a band: District P (Behind → At Risk).");
    expect(risks.some((t) => t.startsWith("District P falling: participation −11.1pp"))).toBe(true);
  });

  it("turns findings into discussion prompts, including grant actions", () => {
    const sep = summary().discussion.map((x) => x.text).join("\n");
    expect(sep).toMatch(/Most of the attendance gain came from more schools running PBL/);
    expect(sep).toMatch(/Did 149 schools really stop running PBL/);
    expect(sep).toMatch(/close this month with budget unspent/);
    const aug = summary({ month: "2025-08" }).discussion.map((x) => x.text).join("\n");
    expect(aug).toMatch(/The August 2025 reports for Learning Support Grant AA, Learning Support Grant BB and Learning Support Grant CC need revision/);
  });

  it("names only the closing grants that cover the selected district", () => {
    const prompts = summary({ district: "District S" }).discussion.map((x) => x.text).join("\n");
    expect(prompts).toMatch(/Learning Support Grant AA closes this month/);
    expect(prompts).not.toMatch(/Grant BB/);
    expect(summary({ district: "District AA" }).discussion.map((x) => x.text).join("\n")).not.toMatch(/closes? this month/);
  });

  it("limits grant lines to grants covering the selected district", () => {
    const s = summary({ district: "District S" });
    expect(s.grants).toHaveLength(1);
    expect(s.grants[0].text).toMatch(/^Learning Support Grant AA/);
    expect(summary({ district: "District AA" }).grants).toEqual([]);
  });

  it("does not claim progress in the first month", () => {
    const s = summary({ month: "2025-07" });
    expect(s.achievements).toHaveLength(1);
    expect(s.achievements[0].text).toMatch(/First reporting month/);
    expect(s.changes).toEqual([]);
    expect(s.schoolLists.stopped).toEqual([]);
  });

  it("exports Markdown and a CSV with one row per school per list", () => {
    const s = summary();
    const md = summaryToMarkdown(s);
    expect(md).toMatch(/^# Monthly PBL review: All districts, September 2025/);
    expect(md).toContain("## Priority follow-up");
    const csv = schoolListsToCsv(s).split("\n");
    expect(csv[0]).toBe("list,district,block,school_code,school_name,ran_pbl,evidence_submitted,attendance_rate,months_ran_to_date,reporting_month");
    expect(csv).toHaveLength(1 + 149 + 385 + 9 + 7);
    expect(csv[1]).toMatch(/^"Ran PBL last month, not this month",District A,/);
  });
});
