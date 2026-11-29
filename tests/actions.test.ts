import { describe, expect, it } from "vitest";
import { recommendActions, reviewDate } from "@/domain/actions";
import { dataset } from "./fixtures";

const d = dataset();
const input = { records: d.records, months: d.months, grants: d.grants, finance: d.finance, reports: d.grantReports, evidence: d.evidence };

describe("recommended actions", () => {
  it("gives 3 to 5 actions per month, each with owner, priority, due date and linked metric", () => {
    for (const m of d.months) {
      const actions = recommendActions(input, m);
      expect(actions.length).toBeGreaterThanOrEqual(3);
      expect(actions.length).toBeLessThanOrEqual(5);
      for (const a of actions) {
        expect(a.ownerRole).not.toBe("");
        expect(["P1", "P2", "P3"]).toContain(a.priority);
        expect(a.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(a.linkedMetric).not.toBe("");
      }
    }
  });

  it("puts the top-ranked block first in September", () => {
    const [first] = recommendActions(input, "2025-09");
    expect(first).toMatchObject({ ruleId: "top-block", priority: "P1", ownerRole: "Block Coordinator", title: "Visit District M - Block 009" });
    expect(first.dueDate).toBe("2025-10-12");
  });

  it("asks for the August grant reports to be revised by the earliest report due date", () => {
    const revise = recommendActions(input, "2025-08").find((a) => a.ruleId === "grant-revision")!;
    expect(revise.priority).toBe("P1");
    expect(revise.dueDate).toBe("2025-09-10");
    expect(revise.scope.grantIds).toEqual(["GRANT_AA_2025", "GRANT_BB_2025", "GRANT_CC_2025"]);
  });

  it("raises evidence collection to P1 while evidence is below target", () => {
    const july = recommendActions(input, "2025-07").find((a) => a.ruleId === "evidence-gap")!;
    const sep = recommendActions(input, "2025-09").find((a) => a.ruleId === "evidence-gap")!;
    expect(july.priority).toBe("P1");
    expect(sep.priority).toBe("P2");
  });

  it("is deterministic, so saved statuses keep matching the same ids", () => {
    expect(recommendActions(input, "2025-09").map((a) => a.id)).toEqual(recommendActions(input, "2025-09").map((a) => a.id));
    expect(reviewDate("2025-09")).toBe("2025-10-05");
    expect(reviewDate("2025-12")).toBe("2026-01-05");
  });
});
