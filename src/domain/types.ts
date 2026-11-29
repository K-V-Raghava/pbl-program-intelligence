/** Reporting month in `YYYY-MM` form, e.g. `2025-09`. */
export type Month = string;

export const GRADES = [6, 7, 8] as const;
export type Grade = (typeof GRADES)[number];

export const SUBJECTS = ["science", "math"] as const;
export type Subject = (typeof SUBJECTS)[number];

export const BANDS = ["On Track", "Behind", "At Risk", "Critical"] as const;
export type Band = (typeof BANDS)[number] | "No data";

/**
 * One school's survey response for one month, normalized.
 * Grade x subject attendance is kept at cell grain so grade/subject filters slice the
 * measures themselves rather than the self-reported "which classes / which subject" answers
 * (which disagree with the attendance numbers for ~44% of responding schools).
 */
export interface SchoolMonthRecord {
  schoolCode: string;
  schoolName: string;
  district: string;
  /** Full block label, e.g. "District A - Block 001". Block numbers repeat across districts, so never key by number alone. */
  block: string;
  month: Month;
  submittedAt: string;
  conducted: boolean;
  evidenceSubmitted: boolean;
  /** What the respondent said they covered. Kept for data-quality checks only. */
  declaredGrades: Grade[];
  declaredSubjects: Subject[];
  enrolment: Record<Grade, number>;
  attendance: Record<Grade, Record<Subject, number>>;
  /** Derived fields as shipped in the source file, kept so ingestion can verify them. */
  provided: {
    totalEnrolment: number;
    totalAttendance: number;
    attendanceRate: number;
    riskStatus: string;
  };
  source: { file: string; row: number };
}

export type Severity = "error" | "warning" | "info";

export interface DataQualityIssue {
  code: string;
  severity: Severity;
  /** What the issue is about: a school code, grant id, file name, etc. */
  entity: string;
  month?: Month;
  message: string;
  source?: string;
}

export interface Grant {
  grantId: string;
  donor: string;
  grantName: string;
  periodStart: string;
  periodEnd: string;
  coveredDistricts: string[];
}

export interface BudgetLineMonth {
  grantId: string;
  month: Month;
  budgetLine: string;
  approvedUnits: number;
  monthlyUtilisedUnits: number;
  /** As reported. Recomputed from monthly figures during reconciliation. */
  cumulativeUtilisedUnitsReported: number;
  cumulativeUtilisationRateReported: number;
  financeNote: string;
}

export interface Milestone {
  name: string;
  status: string;
  ownerRole: string;
}

export interface GrantMonthReport {
  grantId: string;
  month: Month;
  periodEndDate: string;
  reportDueDate: string;
  reportStatus: string;
  coveredDistricts: string[];
  reported: {
    sampledSchoolRecords: number;
    schoolsCompletedPbl: number;
    pblCompletionRate: number;
    schoolsWithEvidence: number;
    evidenceSubmissionRate: number;
    totalEnrolment: number;
    totalAttendance: number;
    attendanceRate: number;
    riskStatus: string;
  };
  milestones: Milestone[];
  milestoneSummaryRaw: string;
  /** Shipped draft text. Treated as untrusted: the claim checker validates it like any generated text. */
  draftReportText: string;
}

export interface EvidenceAsset {
  recordId: string;
  recordType: string;
  grantId: string;
  donor: string;
  month: Month;
  /** A covered district, or "District Group" for grant-wide assets. */
  district: string;
  title: string;
  caption: string;
  fileName: string;
  relativePath: string;
  usageNote: string;
}

export const GRANT_WIDE_DISTRICT = "District Group";

export interface Dataset {
  records: SchoolMonthRecord[];
  months: Month[];
  grants: Grant[];
  finance: BudgetLineMonth[];
  grantReports: GrantMonthReport[];
  evidence: EvidenceAsset[];
  issues: DataQualityIssue[];
}
