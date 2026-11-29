import { MIN_SAMPLE_SCHOOLS } from "@/config/thresholds";
import { delta, type Kpis } from "./metrics";
import { BAND_SEVERITY, bandRange, classify, nextBandUp } from "./risk";
import type { Band } from "./types";

export const INDICATORS = [
  { key: "participation", label: "PBL participation", pick: (k: Kpis) => k.participationRate },
  { key: "evidence", label: "Evidence submission", pick: (k: Kpis) => k.evidenceRate },
  { key: "attendance", label: "Attendance", pick: (k: Kpis) => k.attendanceRate },
] as const;

export type IndicatorKey = (typeof INDICATORS)[number]["key"];

export interface IndicatorAssessment {
  key: IndicatorKey;
  label: string;
  value: number | null;
  band: Band;
  /** Change from the previous month in fractional units (0.05 = +5pp); null for the first month. */
  change: number | null;
  /** The next band up and the distance to it; null when On Track. */
  next: { band: Band; threshold: number; gap: number } | null;
}

export interface AreaAssessment {
  /** Status of the weakest indicator: the same rule the grant performance file uses (verified on all 9 rows). */
  status: Band;
  weakest: IndicatorKey | null;
  indicators: IndicatorAssessment[];
  schools: number;
  smallSample: boolean;
  /** Deterministic, human-readable reasons, strongest first. */
  reasons: string[];
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const pp = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}pp`;

export function assessArea(curr: Kpis, prev?: Kpis | null): AreaAssessment {
  const indicators: IndicatorAssessment[] = INDICATORS.map((ind) => {
    const value = ind.pick(curr);
    return {
      key: ind.key,
      label: ind.label,
      value,
      band: classify(value),
      change: prev ? delta(value, ind.pick(prev)) : null,
      next: nextBandUp(value),
    };
  });

  if (curr.totalSchools === 0) {
    return { status: "No data", weakest: null, indicators, schools: 0, smallSample: true, reasons: ["No schools match this selection."] };
  }

  // Weakest = most severe band; ties broken by the lower value.
  const weakest = [...indicators].sort(
    (a, b) => BAND_SEVERITY[b.band] - BAND_SEVERITY[a.band] || (a.value ?? 1) - (b.value ?? 1),
  )[0];

  const reasons: string[] = [];
  if (weakest.band === "On Track") {
    reasons.push(`On Track: every indicator is ${bandRange("On Track")}.`);
  } else {
    const gap = weakest.next ? `, ${(weakest.next.gap * 100).toFixed(1)}pp below the ${weakest.next.band} threshold` : "";
    reasons.push(`${weakest.band} because ${weakest.label.toLowerCase()} is ${pct(weakest.value ?? 0)} (${weakest.band} is ${bandRange(weakest.band)})${gap}.`);
  }
  for (const ind of indicators) {
    if (ind === weakest || ind.value === null) continue;
    reasons.push(`${ind.label} ${pct(ind.value)} is ${ind.band}.`);
  }
  for (const ind of indicators) {
    if (ind.change !== null && Math.abs(ind.change) >= 0.0005) {
      reasons.push(`${ind.label} ${ind.change > 0 ? "rose" : "fell"} ${pp(ind.change)} from last month.`);
    }
  }
  const smallSample = curr.totalSchools < MIN_SAMPLE_SCHOOLS;
  if (smallSample) {
    reasons.push(`Only ${curr.totalSchools} school${curr.totalSchools === 1 ? "" : "s"}: one school changes these rates sharply, so verify before acting.`);
  }

  return { status: weakest.band, weakest: weakest.key, indicators, schools: curr.totalSchools, smallSample, reasons };
}
