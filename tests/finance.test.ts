import { describe, expect, it } from "vitest";
import { periodMonths, summariseFinance } from "@/domain/finance";
import { dataset } from "./fixtures";

const { grants, finance, issues } = dataset();
const grant = (id: string) => grants.find((g) => g.grantId === id)!;

describe("finance recomputation", () => {
  it("expands the grant period into months", () => {
    expect(periodMonths("2025-07-01", "2025-09-30")).toEqual(["2025-07", "2025-08", "2025-09"]);
    expect(periodMonths("2025-11-01", "2026-02-28")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"]);
  });

  it("rebuilds Grant AA September from monthly spend", () => {
    const s = summariseFinance(grant("GRANT_AA_2025"), finance, "2025-09")!;
    expect(s.totals.approved).toBe(425);
    // Monthly spend sums to 340 (130 + 114 + 96); the file's cumulative columns add to 341.
    expect(s.burn.map((b) => b.units)).toEqual([130, 114, 96]);
    expect(s.totals.cumulative).toBe(340);
    expect(s.lines.reduce((n, l) => n + l.cumulativeReported, 0)).toBe(341);
    expect(s.totals.rate).toBeCloseTo(0.8, 4);
    expect(s.totals.unspent).toBe(85);
    expect(s.isFinalMonth).toBe(true);
    expect(s.totals.variance).toBeCloseTo(-0.2, 4);
  });

  it("flags 'Within plan' notes that the numbers contradict", () => {
    const s = summariseFinance(grant("GRANT_AA_2025"), finance, "2025-09")!;
    expect(s.underspendAlert).toBe(true);
    expect(s.notesContradicted).toBe(true);
    const july = summariseFinance(grant("GRANT_AA_2025"), finance, "2025-07")!;
    expect(july.underspendAlert).toBe(false); // 30.6% vs 33.3% elapsed is within tolerance
  });

  it("catches the shipped cumulative rounding errors", () => {
    const s = summariseFinance(grant("GRANT_AA_2025"), finance, "2025-08")!;
    const line = s.lines.find((l) => l.budgetLine === "Monitoring and reporting")!;
    expect(line.cumulative).toBe(34);
    expect(line.cumulativeReported).toBe(35);
    expect(line.cumulativeMismatch).toBe(true);
    expect(issues.filter((i) => i.code === "FINANCE_CUMULATIVE_MISMATCH")).toHaveLength(4);
    expect(issues.filter((i) => i.code === "FINANCE_NOTE_CONTRADICTED")).toHaveLength(6);
  });

  it("returns null for a month outside the grant period", () => {
    expect(summariseFinance(grant("GRANT_AA_2025"), finance, "2025-10")).toBeNull();
  });
});
