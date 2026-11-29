import { z } from "zod";
import type {
  BudgetLineMonth,
  DataQualityIssue,
  EvidenceAsset,
  Grant,
  GrantMonthReport,
  Milestone,
} from "@/domain/types";
import { EVIDENCE_COLUMNS, FINANCE_COLUMNS, PERFORMANCE_COLUMNS } from "./columns";
import { readTable } from "./csv";

const int = z.string().regex(/^\d+$/).transform(Number);
const dec = z.string().regex(/^\d+(\.\d+)?$/).transform(Number);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const text = z.string().min(1);
const districts = z.string().transform((s) => s.split(";").map((d) => d.trim()).filter(Boolean));

function rejected(file: string, line: string, entity: string, error: z.ZodError): DataQualityIssue {
  return {
    code: "ROW_INVALID",
    severity: "error",
    entity,
    message: "Row rejected: " + error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    source: `${file}:${line}`,
  };
}

const financeRow = z.object({
  grant_id: text,
  donor: text,
  grant_name: text,
  period_start: date,
  period_end: date,
  covered_districts: districts,
  reporting_month: month,
  budget_line: text,
  approved_budget_units: int,
  monthly_utilized_units: int,
  cumulative_utilized_units: int,
  cumulative_utilization_rate: dec,
  finance_note: z.string(),
});

export function parseFinanceCsv(csv: string, file: string) {
  const table = readTable(csv, FINANCE_COLUMNS, file);
  const issues = [...table.issues];
  const finance: BudgetLineMonth[] = [];
  const grants = new Map<string, Grant>();

  for (const row of table.rows) {
    const p = financeRow.safeParse(row);
    if (!p.success) {
      issues.push(rejected(file, row.__line, row.grant_id || file, p.error));
      continue;
    }
    const r = p.data;
    const profile: Grant = {
      grantId: r.grant_id,
      donor: r.donor,
      grantName: r.grant_name,
      periodStart: r.period_start,
      periodEnd: r.period_end,
      coveredDistricts: r.covered_districts,
    };
    const existing = grants.get(r.grant_id);
    if (!existing) grants.set(r.grant_id, profile);
    else if (JSON.stringify(existing) !== JSON.stringify(profile)) {
      issues.push({
        code: "GRANT_PROFILE_INCONSISTENT",
        severity: "error",
        entity: r.grant_id,
        month: r.reporting_month,
        message: "Grant profile (donor, name, period or districts) differs between finance rows; first row kept.",
        source: `${file}:${row.__line}`,
      });
    }
    finance.push({
      grantId: r.grant_id,
      month: r.reporting_month,
      budgetLine: r.budget_line,
      approvedUnits: r.approved_budget_units,
      monthlyUtilisedUnits: r.monthly_utilized_units,
      cumulativeUtilisedUnitsReported: r.cumulative_utilized_units,
      cumulativeUtilisationRateReported: r.cumulative_utilization_rate,
      financeNote: r.finance_note,
    });
  }
  return { grants: [...grants.values()], finance, issues };
}

const MILESTONE = /^(.+?):\s*(.+?)\s*\(([^)]+)\)$/;

export function parseMilestones(summary: string): { milestones: Milestone[]; unparsed: string[] } {
  const milestones: Milestone[] = [];
  const unparsed: string[] = [];
  for (const part of summary.split("|").map((s) => s.trim()).filter(Boolean)) {
    const m = part.match(MILESTONE);
    if (m) milestones.push({ name: m[1].trim(), status: m[2].trim(), ownerRole: m[3].trim() });
    else unparsed.push(part);
  }
  return { milestones, unparsed };
}

const performanceRow = z.object({
  grant_id: text,
  donor: text,
  grant_name: text,
  reporting_month: month,
  period_end_date: date,
  report_due_date: date,
  report_status: text,
  covered_districts: districts,
  sampled_school_records: int,
  schools_completed_pbl: int,
  pbl_completion_rate: dec,
  schools_with_evidence: int,
  evidence_submission_rate: dec,
  total_enrollment: int,
  total_attendance: int,
  attendance_rate: dec,
  risk_status: text,
  milestone_summary: z.string(),
  draft_report_text: z.string(),
});

export function parsePerformanceCsv(csv: string, file: string) {
  const table = readTable(csv, PERFORMANCE_COLUMNS, file);
  const issues = [...table.issues];
  const reports: GrantMonthReport[] = [];
  for (const row of table.rows) {
    const p = performanceRow.safeParse(row);
    if (!p.success) {
      issues.push(rejected(file, row.__line, row.grant_id || file, p.error));
      continue;
    }
    const r = p.data;
    const { milestones, unparsed } = parseMilestones(r.milestone_summary);
    if (unparsed.length) {
      issues.push({
        code: "MILESTONE_UNPARSED",
        severity: "warning",
        entity: r.grant_id,
        month: r.reporting_month,
        message: `Could not parse milestone text: ${unparsed.map((u) => JSON.stringify(u)).join(", ")}.`,
        source: `${file}:${row.__line}`,
      });
    }
    reports.push({
      grantId: r.grant_id,
      month: r.reporting_month,
      periodEndDate: r.period_end_date,
      reportDueDate: r.report_due_date,
      reportStatus: r.report_status,
      coveredDistricts: r.covered_districts,
      reported: {
        sampledSchoolRecords: r.sampled_school_records,
        schoolsCompletedPbl: r.schools_completed_pbl,
        pblCompletionRate: r.pbl_completion_rate,
        schoolsWithEvidence: r.schools_with_evidence,
        evidenceSubmissionRate: r.evidence_submission_rate,
        totalEnrolment: r.total_enrollment,
        totalAttendance: r.total_attendance,
        attendanceRate: r.attendance_rate,
        riskStatus: r.risk_status,
      },
      milestones,
      milestoneSummaryRaw: r.milestone_summary,
      draftReportText: r.draft_report_text,
    });
  }
  return { reports, issues };
}

const evidenceRow = z.object({
  record_id: text,
  record_type: text,
  grant_id: text,
  donor: text,
  reporting_month: month,
  district: text,
  title: text,
  summary_or_caption: z.string(),
  file_name: text,
  relative_path: z
    .string()
    .regex(/^[\w\-/]+\.(png|jpe?g|webp|pdf)$/i, "must be a relative file path")
    .refine((p) => !p.includes(".."), "must not leave the evidence folder"),
  usage_note: z.string(),
});

export function parseEvidenceCsv(csv: string, file: string) {
  const table = readTable(csv, EVIDENCE_COLUMNS, file);
  const issues = [...table.issues];
  const evidence: EvidenceAsset[] = [];
  for (const row of table.rows) {
    const p = evidenceRow.safeParse(row);
    if (!p.success) {
      issues.push(rejected(file, row.__line, row.record_id || file, p.error));
      continue;
    }
    const r = p.data;
    evidence.push({
      recordId: r.record_id,
      recordType: r.record_type,
      grantId: r.grant_id,
      donor: r.donor,
      month: r.reporting_month,
      district: r.district,
      title: r.title,
      caption: r.summary_or_caption,
      fileName: r.file_name,
      relativePath: r.relative_path,
      usageNote: r.usage_note,
    });
  }
  return { evidence, issues };
}
