/**
 * Single source of truth for every threshold the product uses.
 * The risk engine, UI legends, narratives and tests all read from here,
 * so changing a band is a one-line edit.
 *
 * Bands use inclusive lower bounds on unrounded values:
 *   On Track  >= 0.75
 *   Behind    >= 0.60 and < 0.75
 *   At Risk   >= 0.35 and < 0.60
 *   Critical  <  0.35
 */
export const RISK_THRESHOLDS = {
  onTrack: 0.75,
  behind: 0.6,
  atRisk: 0.35,
} as const;

/** Target used when sizing a gap ("how far below On Track is this area?"). */
export const TARGET_RATE = RISK_THRESHOLDS.onTrack;

/**
 * Areas with fewer schools than this are shown but not ranked alongside larger areas:
 * a one-school block swings between 0% and 100% and would dominate any %-based ranking.
 */
export const MIN_SAMPLE_SCHOOLS = 5;

/**
 * Finance: flag a grant when cumulative utilization trails a linear spend plan by more
 * than this many percentage points. The real phasing plan is not in the data, so linear
 * is an explicit, documented assumption.
 */
export const FINANCE_UNDERSPEND_ALERT_PP = 5;

/**
 * Priority score = enrolled students × Σ weight × max(0, TARGET_RATE − indicator rate) × decline multiplier.
 * Size-weighted so a 23-school block 46pp below target outranks a 1-school block at 0%.
 */
export const PRIORITY_WEIGHTS = { participation: 1, evidence: 1, attendance: 1 } as const;
/** Applied when any indicator fell by at least DECLINE_MIN_DROP since last month. */
export const DECLINE_MULTIPLIER = 1.5;
export const DECLINE_MIN_DROP = 0.02;

/**
 * A school that ran PBL but reports attendance below this share of possible sessions is listed
 * for a data check: it is either a real crisis or an entry error (e.g. one section's count
 * entered against whole-grade enrolment). 7 schools per month fall below it in this data.
 */
export const LOW_ATTENDANCE_CHECK = 0.2;

/** Recommended actions: at most this many per month, due this many days after the monthly review. */
export const MAX_ACTIONS = 5;
export const ACTION_DUE_DAYS = { P1: 7, P2: 14, P3: 21 } as const;
/** The monthly review is assumed to happen on this day of the following month. */
export const REVIEW_DAY_OF_NEXT_MONTH = 5;

/** Reported rates in the source files are rounded to 4 decimals; anything beyond this is a real mismatch. */
export const RATE_TOLERANCE = 0.00005;

/** A reported finance rate this far from the recomputed rate (in pp) is worth a warning, not just info. */
export const FINANCE_RATE_WARNING_PP = 0.5;
