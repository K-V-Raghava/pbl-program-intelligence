/**
 * Explicit map from survey question wording to stable column keys.
 * Survey wording changes between form versions; mapping by exact header means a reworded
 * question fails loudly at ingestion instead of silently landing in the wrong field.
 */
export const PBL_COLUMNS = {
  month: "Reporting Month",
  submittedAt: "Timestamp",
  schoolName: "What is the name of your school?",
  schoolCode: "What is your school's synthetic school code?",
  district: "What is the name of your district?",
  block: "Block Details",
  conducted: "Was the PBL project conducted in your school this month?",
  evidenceSubmitted: "Was evidence submitted for the completed PBL project?",
  declaredClasses: "In which class/classes did you conduct the PBL project?",
  declaredSubject: "Which subject do you teach?",
  enrol6: "Total number of students enrolled in Class 6, including all sections",
  sci6: "Average student attendance during the Class 6 PBL Science session. If you did not teach Science in Class 6, enter 0.",
  math6: "Average student attendance during the Class 6 PBL Math session. If you did not teach Math in Class 6, enter 0.",
  enrol7: "Total number of students enrolled in Class 7, including all sections",
  sci7: "Average student attendance during the Class 7 PBL Science session. If you did not teach Science in Class 7, enter 0.",
  math7: "Average student attendance during the Class 7 PBL Math session. If you did not teach Math in Class 7, enter 0.",
  enrol8: "Total number of students enrolled in Class 8, including all sections",
  sci8: "Average student attendance during the Class 8 PBL Science session. If you did not teach Science in Class 8, enter 0.",
  math8: "Average student attendance during the Class 8 PBL Math session. If you did not teach Math in Class 8, enter 0.",
  providedTotalEnrolment: "Derived: Total enrollment across Classes 6-8",
  providedTotalAttendance: "Derived: Total attendance across PBL Science and Math sessions",
  providedAttendanceRate: "Derived: Overall PBL attendance rate",
  providedRiskStatus: "Derived: Risk status",
} as const;

export type PblColumnKey = keyof typeof PBL_COLUMNS;

export const FINANCE_COLUMNS = [
  "grant_id",
  "donor",
  "grant_name",
  "period_start",
  "period_end",
  "covered_districts",
  "reporting_month",
  "budget_line",
  "approved_budget_units",
  "monthly_utilized_units",
  "cumulative_utilized_units",
  "cumulative_utilization_rate",
  "finance_note",
] as const;

export const PERFORMANCE_COLUMNS = [
  "grant_id",
  "donor",
  "grant_name",
  "reporting_month",
  "period_end_date",
  "report_due_date",
  "report_status",
  "covered_districts",
  "sampled_school_records",
  "schools_completed_pbl",
  "pbl_completion_rate",
  "schools_with_evidence",
  "evidence_submission_rate",
  "total_enrollment",
  "total_attendance",
  "attendance_rate",
  "risk_status",
  "milestone_summary",
  "draft_report_text",
] as const;

export const EVIDENCE_COLUMNS = [
  "record_id",
  "record_type",
  "grant_id",
  "donor",
  "reporting_month",
  "district",
  "title",
  "summary_or_caption",
  "file_name",
  "relative_path",
  "usage_note",
] as const;
