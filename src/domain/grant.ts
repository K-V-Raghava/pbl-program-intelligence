import { assessArea, type AreaAssessment } from "./assess";
import { rateMatches } from "./finance";
import { kpis, previousMonth, recordsFor, sumRecords, type Kpis } from "./metrics";
import { GRANT_WIDE_DISTRICT, type EvidenceAsset, type Grant, type GrantMonthReport, type Month, type SchoolMonthRecord } from "./types";

export interface GrantPerformance {
  grantId: string;
  month: Month;
  kpis: Kpis;
  previous: Kpis | null;
  assessment: AreaAssessment;
  /** Per covered district, weakest attendance first: tells the report which district pulls the grant down. */
  byDistrict: { district: string; kpis: Kpis; assessment: AreaAssessment }[];
}

/** Recompute a grant's performance from school-level data for its covered districts. */
export function grantPerformance(
  records: readonly SchoolMonthRecord[],
  months: readonly Month[],
  grant: Grant,
  month: Month,
): GrantPerformance {
  const geo = { districts: grant.coveredDistricts };
  const curr = kpis(sumRecords(recordsFor(records, month, geo)));
  const prevMonth = previousMonth(months, month);
  const prev = prevMonth ? kpis(sumRecords(recordsFor(records, prevMonth, geo))) : null;

  const byDistrict = grant.coveredDistricts
    .map((district) => {
      const k = kpis(sumRecords(recordsFor(records, month, { districts: [district] })));
      const p = prevMonth ? kpis(sumRecords(recordsFor(records, prevMonth, { districts: [district] }))) : null;
      return { district, kpis: k, assessment: assessArea(k, p) };
    })
    .sort((a, b) => (a.kpis.attendanceRate ?? 0) - (b.kpis.attendanceRate ?? 0));

  return { grantId: grant.grantId, month, kpis: curr, previous: prev, assessment: assessArea(curr, prev), byDistrict };
}

export interface ReconciliationCheck {
  field: string;
  label: string;
  reported: number | string;
  computed: number | string;
  ok: boolean;
}

/** Compare a shipped grant performance row with the same figures recomputed from school data. */
export function reconcileGrantReport(report: GrantMonthReport, perf: GrantPerformance): ReconciliationCheck[] {
  const k = perf.kpis;
  const r = report.reported;
  const count = (field: string, label: string, reported: number, computed: number): ReconciliationCheck => ({
    field,
    label,
    reported,
    computed,
    ok: reported === computed,
  });
  const rate = (field: string, label: string, reported: number, computed: number | null): ReconciliationCheck => ({
    field,
    label,
    reported,
    computed: computed ?? "n/a",
    ok: computed !== null && rateMatches(reported, computed),
  });
  return [
    count("sampled_school_records", "Schools", r.sampledSchoolRecords, k.totalSchools),
    count("schools_completed_pbl", "Schools that ran PBL", r.schoolsCompletedPbl, k.participatingSchools),
    rate("pbl_completion_rate", "PBL participation rate", r.pblCompletionRate, k.participationRate),
    count("schools_with_evidence", "Schools with evidence", r.schoolsWithEvidence, k.evidenceSchools),
    rate("evidence_submission_rate", "Evidence submission rate", r.evidenceSubmissionRate, k.evidenceRate),
    count("total_enrollment", "Enrolment", r.totalEnrolment, k.totalEnrolment),
    count("total_attendance", "Attended student-sessions", r.totalAttendance, k.attendedSessions),
    rate("attendance_rate", "Attendance rate", r.attendanceRate, k.attendanceRate),
    {
      field: "risk_status",
      label: "Risk status",
      reported: r.riskStatus,
      computed: perf.assessment.status,
      ok: r.riskStatus === perf.assessment.status,
    },
  ];
}

export interface LinkedEvidence {
  asset: EvidenceAsset;
  scope: "district" | "grant-wide";
  /** True if the asset is from the selected month; earlier assets in the grant period are still linkable. */
  sameMonth: boolean;
}

/**
 * Evidence a grant report for `month` may cite: same grant, dated within the grant period up to
 * and including `month`, and either grant-wide or from a covered district.
 */
export function linkedEvidence(evidence: readonly EvidenceAsset[], grant: Grant, month: Month): LinkedEvidence[] {
  return evidence
    .filter(
      (e) =>
        e.grantId === grant.grantId &&
        e.month <= month &&
        e.month >= grant.periodStart.slice(0, 7) &&
        (e.district === GRANT_WIDE_DISTRICT || grant.coveredDistricts.includes(e.district)),
    )
    .map((asset) => ({
      asset,
      scope: asset.district === GRANT_WIDE_DISTRICT ? ("grant-wide" as const) : ("district" as const),
      sameMonth: asset.month === month,
    }))
    .sort((a, b) => b.asset.month.localeCompare(a.asset.month) || a.asset.recordId.localeCompare(b.asset.recordId));
}
