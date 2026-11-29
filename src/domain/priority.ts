import {
  DECLINE_MIN_DROP,
  DECLINE_MULTIPLIER,
  MIN_SAMPLE_SCHOOLS,
  PRIORITY_WEIGHTS,
  TARGET_RATE,
} from "@/config/thresholds";
import { INDICATORS, type IndicatorKey } from "./assess";
import type { Kpis } from "./metrics";

export interface PriorityBreakdown {
  /** Higher = follow up sooner. Zero when every indicator is at or above target. */
  score: number;
  students: number;
  /** Shortfall below target per indicator, in fractional units (0.46 = 46pp below). */
  gaps: Record<IndicatorKey, number>;
  /** Student-sessions that would have to be attended to reach the attendance target. */
  sessionsShort: number;
  /** Additional schools needed to reach target participation / evidence. */
  schoolsShort: { participation: number; evidence: number };
  declined: IndicatorKey[];
  multiplier: number;
  /** Too few schools to rank against larger areas; reviewed separately. */
  smallSample: boolean;
  /** Plain-language reason, built from the numbers above. */
  reason: string;
}

const pp = (x: number) => `${(x * 100).toFixed(1)}pp`;
const listJoin = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

export function priorityOf(curr: Kpis, prev?: Kpis | null): PriorityBreakdown {
  const gaps = {} as Record<IndicatorKey, number>;
  const declined: IndicatorKey[] = [];
  let weighted = 0;
  for (const ind of INDICATORS) {
    const value = ind.pick(curr);
    const gap = value === null ? 0 : Math.max(0, TARGET_RATE - value);
    gaps[ind.key] = gap;
    weighted += PRIORITY_WEIGHTS[ind.key] * gap;
    const before = prev ? ind.pick(prev) : null;
    if (value !== null && before !== null && before - value >= DECLINE_MIN_DROP) declined.push(ind.key);
  }
  const multiplier = declined.length ? DECLINE_MULTIPLIER : 1;
  const students = curr.totalEnrolment;
  const score = students * weighted * multiplier;

  const sessionsShort = Math.max(0, Math.ceil(TARGET_RATE * curr.possibleSessions - curr.attendedSessions));
  const schoolsShort = {
    participation: Math.max(0, Math.ceil(TARGET_RATE * curr.totalSchools - curr.participatingSchools)),
    evidence: Math.max(0, Math.ceil(TARGET_RATE * curr.totalSchools - curr.evidenceSchools)),
  };

  const single = curr.totalSchools === 1;
  const parts: string[] = [];
  if (gaps.attendance > 0) parts.push(`attendance ${pp(gaps.attendance)} below target (${sessionsShort.toLocaleString("en-IN")} student-sessions short)`);
  if (gaps.participation > 0) {
    parts.push(single ? "did not run PBL" : `${schoolsShort.participation} more school${schoolsShort.participation === 1 ? "" : "s"} needed running PBL`);
  }
  if (gaps.evidence > 0) {
    parts.push(single ? "no evidence submitted" : `${schoolsShort.evidence} more school${schoolsShort.evidence === 1 ? "" : "s"} needed submitting evidence`);
  }
  if (declined.length) parts.push(`${listJoin(declined)} fell since last month`);
  const reason = parts.length ? `${students.toLocaleString("en-IN")} students; ${parts.join("; ")}.` : "All indicators at or above target.";

  return {
    score,
    students,
    gaps,
    sessionsShort,
    schoolsShort,
    declined,
    multiplier,
    smallSample: curr.totalSchools < MIN_SAMPLE_SCHOOLS,
    reason,
  };
}
