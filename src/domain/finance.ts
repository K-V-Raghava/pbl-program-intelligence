import { FINANCE_UNDERSPEND_ALERT_PP, RATE_TOLERANCE } from "@/config/thresholds";
import type { BudgetLineMonth, Grant, Month } from "./types";

/** Months covered by a grant period, e.g. 2025-07-01..2025-09-30 → [2025-07, 2025-08, 2025-09]. */
export function periodMonths(start: string, end: string): Month[] {
  const out: Month[] = [];
  let [y, m] = start.slice(0, 7).split("-").map(Number);
  const [ey, em] = end.slice(0, 7).split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export interface FinanceLine {
  budgetLine: string;
  approved: number;
  monthlyUtilised: number;
  /** Recomputed as the running sum of monthly figures; the source of truth. */
  cumulative: number;
  cumulativeReported: number;
  rate: number;
  rateReported: number;
  cumulativeMismatch: boolean;
  /** Reported rate − recomputed rate, in fractional units. */
  rateDifference: number;
  note: string;
}

export interface FinanceSummary {
  grantId: string;
  month: Month;
  monthsElapsed: number;
  monthsTotal: number;
  isFinalMonth: boolean;
  lines: FinanceLine[];
  totals: {
    approved: number;
    monthlyUtilised: number;
    cumulative: number;
    rate: number;
    /** Utilization a linear spend plan would expect by the end of this month (assumption: the phasing plan is not in the data). */
    expectedRate: number;
    /** rate − expectedRate; negative means behind plan. */
    variance: number;
    unspent: number;
  };
  burn: { month: Month; units: number }[];
  underspendAlert: boolean;
  /** True when every finance note says "Within plan" even though the computed variance raises an alert. */
  notesContradicted: boolean;
}

/**
 * Recompute finance for one grant up to `month`. Cumulative figures and rates are rebuilt from
 * monthly utilization because the shipped cumulative columns contain rounding errors
 * (4 of 45 cumulative values off by one unit; reported rates up to 1.1pp away from the recomputed ones).
 */
export function summariseFinance(grant: Grant, rows: readonly BudgetLineMonth[], month: Month): FinanceSummary | null {
  const months = periodMonths(grant.periodStart, grant.periodEnd);
  const idx = months.indexOf(month);
  if (idx === -1) return null;
  const upTo = new Set(months.slice(0, idx + 1));
  const mine = rows.filter((r) => r.grantId === grant.grantId && upTo.has(r.month));
  const current = mine.filter((r) => r.month === month);
  if (!current.length) return null;

  const lines: FinanceLine[] = current.map((r) => {
    const cumulative = mine
      .filter((x) => x.budgetLine === r.budgetLine)
      .reduce((s, x) => s + x.monthlyUtilisedUnits, 0);
    const rate = r.approvedUnits > 0 ? cumulative / r.approvedUnits : 0;
    return {
      budgetLine: r.budgetLine,
      approved: r.approvedUnits,
      monthlyUtilised: r.monthlyUtilisedUnits,
      cumulative,
      cumulativeReported: r.cumulativeUtilisedUnitsReported,
      rate,
      rateReported: r.cumulativeUtilisationRateReported,
      cumulativeMismatch: cumulative !== r.cumulativeUtilisedUnitsReported,
      rateDifference: r.cumulativeUtilisationRateReported - rate,
      note: r.financeNote,
    };
  });

  const approved = lines.reduce((s, l) => s + l.approved, 0);
  const cumulative = lines.reduce((s, l) => s + l.cumulative, 0);
  const monthlyUtilised = lines.reduce((s, l) => s + l.monthlyUtilised, 0);
  const rate = approved > 0 ? cumulative / approved : 0;
  const expectedRate = (idx + 1) / months.length;
  const variance = rate - expectedRate;
  const underspendAlert = variance < -FINANCE_UNDERSPEND_ALERT_PP / 100;

  const burn = months.slice(0, idx + 1).map((m) => ({
    month: m,
    units: mine.filter((r) => r.month === m).reduce((s, r) => s + r.monthlyUtilisedUnits, 0),
  }));

  return {
    grantId: grant.grantId,
    month,
    monthsElapsed: idx + 1,
    monthsTotal: months.length,
    isFinalMonth: idx === months.length - 1,
    lines,
    totals: { approved, monthlyUtilised, cumulative, rate, expectedRate, variance, unspent: approved - cumulative },
    burn,
    underspendAlert,
    notesContradicted: underspendAlert && lines.every((l) => /within plan/i.test(l.note)),
  };
}

export function rateMatches(reported: number, computed: number) {
  return Math.abs(reported - computed) <= RATE_TOLERANCE;
}
