import { describe, expect, it } from "vitest";
import { grantPerformance, linkedEvidence, reconcileGrantReport } from "@/domain/grant";
import { dataset } from "./fixtures";

const { records, months, grants, grantReports, evidence } = dataset();
const grant = (id: string) => grants.find((g) => g.grantId === id)!;

describe("grant performance is rebuilt from school data", () => {
  it.each(grantReports.map((r) => [r.grantId, r.month, r] as const))("%s %s reconciles on every field", (_id, _m, report) => {
    const perf = grantPerformance(records, months, grant(report.grantId), report.month);
    const checks = reconcileGrantReport(report, perf);
    expect(checks.filter((c) => !c.ok)).toEqual([]);
  });

  it("detects a tampered figure", () => {
    const report = structuredClone(grantReports[0]);
    report.reported.schoolsWithEvidence += 1;
    const checks = reconcileGrantReport(report, grantPerformance(records, months, grant(report.grantId), report.month));
    expect(checks.find((c) => c.field === "schools_with_evidence")?.ok).toBe(false);
  });

  it("names District S as the district pulling Grant AA's September attendance down", () => {
    const perf = grantPerformance(records, months, grant("GRANT_AA_2025"), "2025-09");
    expect(perf.assessment.status).toBe("At Risk");
    expect(perf.byDistrict[0].district).toBe("District S");
    expect(perf.byDistrict[0].kpis.attendanceRate).toBeCloseTo(0.4222, 3);
  });

  it("does not confuse District AA with Grant AA", () => {
    expect(grant("GRANT_AA_2025").coveredDistricts).not.toContain("District AA");
  });
});

describe("linked evidence", () => {
  it("links nothing for July: reports must not imply evidence that does not exist", () => {
    for (const g of grants) expect(linkedEvidence(evidence, g, "2025-07")).toEqual([]);
  });

  it("links earlier in-period assets plus grant-wide assets for September", () => {
    const linked = linkedEvidence(evidence, grant("GRANT_AA_2025"), "2025-09");
    expect(linked.map((l) => l.asset.recordId).sort()).toEqual(["MEDIA_AA_01", "NEWS_AA_01", "RECOG_AA_01"]);
    expect(linked.find((l) => l.asset.recordId === "MEDIA_AA_01")?.sameMonth).toBe(false);
    expect(linked.find((l) => l.asset.recordId === "NEWS_AA_01")?.scope).toBe("grant-wide");
  });

  it("never links another grant's assets", () => {
    const linked = linkedEvidence(evidence, grant("GRANT_BB_2025"), "2025-09");
    expect(linked.every((l) => l.asset.grantId === "GRANT_BB_2025")).toBe(true);
  });
});
