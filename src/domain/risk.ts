import { RISK_THRESHOLDS } from "@/config/thresholds";
import type { Band } from "./types";

/** Higher = worse. Used to pick an area's weakest indicator. */
export const BAND_SEVERITY: Record<Band, number> = {
  "No data": -1,
  "On Track": 0,
  Behind: 1,
  "At Risk": 2,
  Critical: 3,
};

/**
 * Classify a rate. Compares the unrounded value with inclusive lower bounds,
 * so 0.75 exactly is On Track and 0.7499 is Behind. A missing rate (no schools,
 * no enrolment) is "No data", never "Critical".
 */
export function classify(rate: number | null | undefined): Band {
  if (rate === null || rate === undefined || Number.isNaN(rate)) return "No data";
  if (rate >= RISK_THRESHOLDS.onTrack) return "On Track";
  if (rate >= RISK_THRESHOLDS.behind) return "Behind";
  if (rate >= RISK_THRESHOLDS.atRisk) return "At Risk";
  return "Critical";
}

/** The band's range as text, e.g. "35% to under 60%". Built from config so explanations never drift from the rules. */
export function bandRange(band: Band): string {
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  switch (band) {
    case "On Track":
      return `${pct(RISK_THRESHOLDS.onTrack)} and above`;
    case "Behind":
      return `${pct(RISK_THRESHOLDS.behind)} to under ${pct(RISK_THRESHOLDS.onTrack)}`;
    case "At Risk":
      return `${pct(RISK_THRESHOLDS.atRisk)} to under ${pct(RISK_THRESHOLDS.behind)}`;
    case "Critical":
      return `under ${pct(RISK_THRESHOLDS.atRisk)}`;
    default:
      return "no data";
  }
}

/** The next band up and how far away it is, or null when already On Track or no data. */
export function nextBandUp(rate: number | null): { band: Band; threshold: number; gap: number } | null {
  if (rate === null || Number.isNaN(rate)) return null;
  const steps: Array<[Band, number]> = [
    ["At Risk", RISK_THRESHOLDS.atRisk],
    ["Behind", RISK_THRESHOLDS.behind],
    ["On Track", RISK_THRESHOLDS.onTrack],
  ];
  for (const [band, threshold] of steps) {
    if (rate < threshold) return { band, threshold, gap: threshold - rate };
  }
  return null;
}

export function worseOf(a: Band, b: Band): Band {
  return BAND_SEVERITY[b] > BAND_SEVERITY[a] ? b : a;
}
