import { describe, expect, it } from "vitest";
import { assessArea } from "@/domain/assess";
import { decomposeAttendanceChange, kpis, recordSums, recordsFor, sumRecords } from "@/domain/metrics";
import { classify } from "@/domain/risk";
import { dataset, record } from "./fixtures";

describe("programme KPIs (verified against the source files)", () => {
  const { records } = dataset();
  const month = (m: string) => kpis(sumRecords(recordsFor(records, m)));

  it("computes September headline metrics", () => {
    const k = month("2025-09");
    expect(k.totalSchools).toBe(2300);
    expect(k.participatingSchools).toBe(2119);
    expect(k.participationRate).toBeCloseTo(0.9213, 4);
    expect(k.evidenceRate).toBeCloseTo(0.7539, 4);
    expect(k.totalEnrolment).toBe(402142);
    expect(k.attendedSessions).toBe(487336);
    expect(k.possibleSessions).toBe(804284);
    expect(k.attendanceRate).toBeCloseTo(0.6059, 4);
    expect(k.attendanceRateParticipating).toBeCloseTo(0.6513, 4);
  });

  it("shows the July → September trend", () => {
    expect(month("2025-07").participationRate).toBeCloseTo(0.7335, 4);
    expect(month("2025-08").participationRate).toBeCloseTo(0.8257, 4);
    expect(month("2025-07").attendanceRate).toBeCloseTo(0.4346, 4);
    expect(month("2025-08").attendanceRate).toBeCloseTo(0.5205, 4);
  });

  it("reproduces every school's shipped attendance rate and risk status when unfiltered", () => {
    for (const r of records) {
      const k = kpis(recordSums(r)!);
      expect(Math.abs((k.attendanceRate ?? 0) - r.provided.attendanceRate)).toBeLessThanOrEqual(0.00005);
      expect(classify(r.provided.attendanceRate)).toBe(r.provided.riskStatus);
    }
  });
});

describe("pooled rates, never averaged rates", () => {
  it("District AA in Sep is Critical pooled (30.1%) though the mean of school rates says Behind (62.9%)", () => {
    const rows = recordsFor(dataset().records, "2025-09", { districts: ["District AA"] });
    const meanOfRates = rows.reduce((s, r) => s + r.provided.attendanceRate, 0) / rows.length;
    const pooled = kpis(sumRecords(rows)).attendanceRate!;
    expect(meanOfRates).toBeCloseTo(0.6286, 4);
    expect(pooled).toBeCloseTo(0.3007, 4);
    expect(classify(meanOfRates)).toBe("Behind");
    expect(classify(pooled)).toBe("Critical");
    expect(assessArea(kpis(sumRecords(rows))).status).toBe("Critical");
  });
});

describe("attendance change decomposition", () => {
  it("splits Aug → Sep +8.5pp into reach and session effects that add up exactly", () => {
    const { records } = dataset();
    const aug = kpis(sumRecords(recordsFor(records, "2025-08")));
    const sep = kpis(sumRecords(recordsFor(records, "2025-09")));
    const d = decomposeAttendanceChange(sep, aug)!;
    expect(d.total).toBeCloseTo(sep.attendanceRate! - aug.attendanceRate!, 12);
    expect(d.total).toBeCloseTo(0.0854, 3);
    // Most of the gain is more schools running PBL, not better-attended sessions.
    expect(d.reach).toBeGreaterThan(d.session);
    expect(sep.attendanceRateParticipating! - aug.attendanceRateParticipating!).toBeCloseTo(0.0202, 3);
  });
});

describe("grade and subject slices act on the measures", () => {
  it("counts Grade 7 attendance from cells, not from the self-reported class list", () => {
    const rows = recordsFor(dataset().records, "2025-09");
    const declared = rows.filter((r) => r.conducted && r.declaredGrades.includes(7)).length;
    const k = kpis(sumRecords(rows, { grades: [7] }));
    expect(declared).toBe(1577);
    expect(k.participatingSchools).toBeGreaterThan(2100); // every school that ran PBL and has Grade 7 students
  });

  it("uses enrolment × selected subjects as the denominator", () => {
    const r = record();
    const science = kpis(recordSums(r, { subjects: ["science"] })!);
    expect(science.possibleSessions).toBe(30);
    expect(science.attendanceRate).toBeCloseTo(24 / 30, 10);
    const g6 = kpis(recordSums(r, { grades: [6] })!);
    expect(g6.possibleSessions).toBe(20);
  });

  it("drops a school from a grade slice when it has no students in that grade", () => {
    const r = record({ enrolment: { 6: 10, 7: 0, 8: 10 }, attendance: { 6: { science: 5, math: 5 }, 7: { science: 0, math: 0 }, 8: { science: 5, math: 5 } } });
    expect(recordSums(r, { grades: [7] })).toBeNull();
    expect(recordSums(r, { grades: [7, 8] })?.schools).toBe(1);
  });
});
