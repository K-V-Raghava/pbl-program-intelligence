import { GRADES, SUBJECTS, type Grade, type Month, type SchoolMonthRecord, type Subject } from "./types";

/**
 * Additive counts. Every metric is a ratio of two of these, computed only after summing.
 * Never average per-school rates: in District AA (Sep 2025) the mean of school rates is
 * 62.9% (Behind) while the pooled rate is 30.1% (Critical).
 */
export interface Sums {
  schools: number;
  participating: number;
  evidence: number;
  enrolled: number;
  /** Enrolment in schools that ran PBL this month. */
  enrolledParticipating: number;
  /** Student-sessions attended (each student can attend a Science and a Math session). */
  attended: number;
  /** Student-sessions possible = enrolment × subjects in the slice. */
  possibleSessions: number;
  possibleSessionsParticipating: number;
}

export const ZERO_SUMS: Sums = Object.freeze({
  schools: 0,
  participating: 0,
  evidence: 0,
  enrolled: 0,
  enrolledParticipating: 0,
  attended: 0,
  possibleSessions: 0,
  possibleSessionsParticipating: 0,
});

export function addSums(a: Sums, b: Sums): Sums {
  return {
    schools: a.schools + b.schools,
    participating: a.participating + b.participating,
    evidence: a.evidence + b.evidence,
    enrolled: a.enrolled + b.enrolled,
    enrolledParticipating: a.enrolledParticipating + b.enrolledParticipating,
    attended: a.attended + b.attended,
    possibleSessions: a.possibleSessions + b.possibleSessions,
    possibleSessionsParticipating: a.possibleSessionsParticipating + b.possibleSessionsParticipating,
  };
}

/**
 * Grade/subject slice applied to the measures. Empty or missing means "all".
 * A school is in a grade slice if it has students enrolled in at least one selected grade.
 * Participation and evidence stay school-level answers (the survey asks them once per school).
 */
export interface Slice {
  grades?: readonly Grade[];
  subjects?: readonly Subject[];
}

function resolveSlice(slice: Slice = {}) {
  const grades = slice.grades?.length ? slice.grades : GRADES;
  const subjects = slice.subjects?.length ? slice.subjects : SUBJECTS;
  return { grades, subjects };
}

/** Contribution of one school-month to the totals, or null if the school is outside the grade slice. */
export function recordSums(r: SchoolMonthRecord, slice: Slice = {}): Sums | null {
  const { grades, subjects } = resolveSlice(slice);
  let enrolled = 0;
  let attended = 0;
  for (const g of grades) {
    enrolled += r.enrolment[g];
    for (const s of subjects) attended += r.attendance[g][s];
  }
  if (enrolled === 0) return null;
  const possible = enrolled * subjects.length;
  return {
    schools: 1,
    participating: r.conducted ? 1 : 0,
    evidence: r.evidenceSubmitted ? 1 : 0,
    enrolled,
    enrolledParticipating: r.conducted ? enrolled : 0,
    attended,
    possibleSessions: possible,
    possibleSessionsParticipating: r.conducted ? possible : 0,
  };
}

export function sumRecords(records: Iterable<SchoolMonthRecord>, slice: Slice = {}): Sums {
  let total = ZERO_SUMS;
  for (const r of records) {
    const s = recordSums(r, slice);
    if (s) total = addSums(total, s);
  }
  return total;
}

export function ratio(numerator: number, denominator: number): number | null {
  return denominator > 0 ? numerator / denominator : null;
}

export interface Kpis {
  totalSchools: number;
  participatingSchools: number;
  participationRate: number | null;
  evidenceSchools: number;
  /** Evidence ÷ all schools. Headline definition; matches the grant performance file. */
  evidenceRate: number | null;
  /** Evidence ÷ schools that ran PBL: how well completed projects are documented. */
  evidenceRateOfParticipating: number | null;
  totalEnrolment: number;
  studentsReached: number;
  attendedSessions: number;
  possibleSessions: number;
  /** Attended ÷ possible student-sessions across all schools. Matches the source's derived rate and the grant file. */
  attendanceRate: number | null;
  /** Same, only in schools that ran PBL: the quality of sessions that actually happened. */
  attendanceRateParticipating: number | null;
  /** Share of possible sessions that sit in schools that ran PBL. attendanceRate = this × attendanceRateParticipating. */
  reachShare: number | null;
}

export function kpis(s: Sums): Kpis {
  return {
    totalSchools: s.schools,
    participatingSchools: s.participating,
    participationRate: ratio(s.participating, s.schools),
    evidenceSchools: s.evidence,
    evidenceRate: ratio(s.evidence, s.schools),
    evidenceRateOfParticipating: ratio(s.evidence, s.participating),
    totalEnrolment: s.enrolled,
    studentsReached: s.enrolledParticipating,
    attendedSessions: s.attended,
    possibleSessions: s.possibleSessions,
    attendanceRate: ratio(s.attended, s.possibleSessions),
    attendanceRateParticipating: ratio(s.attended, s.possibleSessionsParticipating),
    reachShare: ratio(s.possibleSessionsParticipating, s.possibleSessions),
  };
}

/** Difference in a rate, in fractional units (0.085 = +8.5pp). Null when either side is missing. */
export function delta(curr: number | null, prev: number | null | undefined): number | null {
  if (curr === null || prev === null || prev === undefined) return null;
  return curr - prev;
}

/**
 * Split a month-over-month change in headline attendance into
 *  - reach: more (or fewer) schools running PBL, and
 *  - session: better (or worse) attendance where PBL ran.
 * attendance = reachShare × sessionRate, so Δ = ΔreachShare × sessionRate₀ + reachShare₁ × ΔsessionRate (exact).
 * Works because schools that did not run PBL report zero attendance (checked at ingestion).
 */
export function decomposeAttendanceChange(curr: Kpis, prev: Kpis) {
  const s0 = prev.reachShare;
  const s1 = curr.reachShare;
  const r0 = prev.attendanceRateParticipating;
  const r1 = curr.attendanceRateParticipating;
  if (s0 === null || s1 === null || r0 === null || r1 === null) return null;
  const reach = (s1 - s0) * r0;
  const session = s1 * (r1 - r0);
  return { total: reach + session, reach, session };
}

export interface GeoFilter {
  districts?: readonly string[];
  blocks?: readonly string[];
}

export function inGeo(r: SchoolMonthRecord, f: GeoFilter): boolean {
  if (f.districts?.length && !f.districts.includes(r.district)) return false;
  if (f.blocks?.length && !f.blocks.includes(r.block)) return false;
  return true;
}

export function recordsFor(records: readonly SchoolMonthRecord[], month: Month, geo: GeoFilter = {}) {
  return records.filter((r) => r.month === month && inGeo(r, geo));
}

/**
 * Share of schools that ran PBL whose reported attendance covers a class or subject they did not
 * declare. This is why grade/subject slices use attendance cells, not the declared answers.
 */
export function declaredScopeMismatchShare(records: readonly SchoolMonthRecord[], month: Month): number | null {
  let ran = 0;
  let mismatched = 0;
  for (const r of records) {
    if (r.month !== month || !r.conducted) continue;
    ran += 1;
    const undeclared = GRADES.some((g) =>
      SUBJECTS.some((s) => r.attendance[g][s] > 0 && !(r.declaredGrades.includes(g) && r.declaredSubjects.includes(s))),
    );
    if (undeclared) mismatched += 1;
  }
  return ratio(mismatched, ran);
}

export function previousMonth(months: readonly Month[], month: Month): Month | null {
  const sorted = [...months].sort();
  const i = sorted.indexOf(month);
  return i > 0 ? sorted[i - 1] : null;
}
