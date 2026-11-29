import { describe, expect, it } from "vitest";
import { assessArea } from "@/domain/assess";
import { kpis, ZERO_SUMS } from "@/domain/metrics";
import { bandRange, classify, nextBandUp } from "@/domain/risk";
import { RISK_THRESHOLDS } from "@/config/thresholds";

describe("classify: inclusive lower bounds on unrounded values", () => {
  it.each([
    [1, "On Track"],
    [0.75, "On Track"],
    [0.7499, "Behind"],
    [0.6, "Behind"],
    [0.5999, "At Risk"],
    [0.35, "At Risk"],
    [0.3499, "Critical"],
    [0, "Critical"],
  ])("%s → %s", (rate, band) => {
    expect(classify(rate)).toBe(band);
  });

  it("treats a missing rate as No data, never Critical", () => {
    expect(classify(null)).toBe("No data");
    expect(classify(Number.NaN)).toBe("No data");
  });

  it("does not round before classifying (75.39% evidence in Sep is On Track, 74.96% is not)", () => {
    expect(classify(0.7539)).toBe("On Track");
    expect(classify(0.74996)).toBe("Behind");
  });

  it("builds band text from config so explanations cannot drift", () => {
    expect(bandRange("At Risk")).toBe(`${RISK_THRESHOLDS.atRisk * 100}% to under ${RISK_THRESHOLDS.behind * 100}%`);
  });

  it("reports the distance to the next band", () => {
    const next = nextBandUp(0.422);
    expect(next?.band).toBe("Behind");
    expect(next?.gap).toBeCloseTo(0.178, 6);
    expect(nextBandUp(0.8)).toBeNull();
  });
});

describe("assessArea", () => {
  it("returns No data for an empty selection", () => {
    expect(assessArea(kpis(ZERO_SUMS)).status).toBe("No data");
  });

  it("takes the weakest indicator as the area status and explains it", () => {
    const a = assessArea(
      kpis({ schools: 10, participating: 9, evidence: 8, enrolled: 100, enrolledParticipating: 90, attended: 80, possibleSessions: 200, possibleSessionsParticipating: 180 }),
    );
    expect(a.status).toBe("At Risk"); // attendance 40%
    expect(a.weakest).toBe("attendance");
    expect(a.reasons[0]).toMatch(/^At Risk because attendance is 40\.0%/);
  });

  it("flags small samples", () => {
    const a = assessArea(
      kpis({ schools: 1, participating: 0, evidence: 0, enrolled: 50, enrolledParticipating: 0, attended: 0, possibleSessions: 100, possibleSessionsParticipating: 0 }),
    );
    expect(a.smallSample).toBe(true);
    expect(a.reasons.at(-1)).toMatch(/Only 1 school/);
  });
});
