import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/* ---------- Source data (replaced on every ingest) ---------- */

export const schools = sqliteTable(
  "schools",
  {
    code: text("code").primaryKey(),
    name: text("name").notNull(),
    district: text("district").notNull(),
    /** Full label ("District A - Block 001"); block numbers repeat across districts. */
    block: text("block").notNull(),
  },
  (t) => [index("schools_district_block").on(t.district, t.block)],
);

export const schoolMonths = sqliteTable(
  "school_months",
  {
    schoolCode: text("school_code").notNull().references(() => schools.code),
    month: text("month").notNull(),
    submittedAt: text("submitted_at").notNull(),
    conducted: integer("conducted", { mode: "boolean" }).notNull(),
    evidenceSubmitted: integer("evidence_submitted", { mode: "boolean" }).notNull(),
    declaredGrades: text("declared_grades", { mode: "json" }).$type<number[]>().notNull(),
    declaredSubjects: text("declared_subjects", { mode: "json" }).$type<string[]>().notNull(),
    providedTotalEnrolment: integer("provided_total_enrolment").notNull(),
    providedTotalAttendance: integer("provided_total_attendance").notNull(),
    providedAttendanceRate: real("provided_attendance_rate").notNull(),
    providedRiskStatus: text("provided_risk_status").notNull(),
    sourceFile: text("source_file").notNull(),
    sourceRow: integer("source_row").notNull(),
  },
  (t) => [primaryKey({ columns: [t.schoolCode, t.month] }), index("school_months_month").on(t.month)],
);

/** Measure grain: one row per school, month, grade and subject. Enrolment repeats per subject by design (it is per grade). */
export const sessionCells = sqliteTable(
  "session_cells",
  {
    schoolCode: text("school_code").notNull(),
    month: text("month").notNull(),
    grade: integer("grade").notNull(),
    subject: text("subject", { enum: ["science", "math"] }).notNull(),
    enrolled: integer("enrolled").notNull(),
    attended: integer("attended").notNull(),
  },
  (t) => [primaryKey({ columns: [t.schoolCode, t.month, t.grade, t.subject] })],
);

export const grants = sqliteTable("grants", {
  grantId: text("grant_id").primaryKey(),
  donor: text("donor").notNull(),
  grantName: text("grant_name").notNull(),
  periodStart: text("period_start").notNull(),
  periodEnd: text("period_end").notNull(),
});

export const grantDistricts = sqliteTable(
  "grant_districts",
  {
    grantId: text("grant_id").notNull().references(() => grants.grantId),
    district: text("district").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.grantId, t.district] })],
);

export const budgetLineMonths = sqliteTable(
  "budget_line_months",
  {
    grantId: text("grant_id").notNull().references(() => grants.grantId),
    month: text("month").notNull(),
    budgetLine: text("budget_line").notNull(),
    approvedUnits: integer("approved_units").notNull(),
    monthlyUtilisedUnits: integer("monthly_utilised_units").notNull(),
    cumulativeUtilisedUnitsReported: integer("cumulative_utilised_units_reported").notNull(),
    cumulativeUtilisationRateReported: real("cumulative_utilisation_rate_reported").notNull(),
    financeNote: text("finance_note").notNull(),
  },
  (t) => [primaryKey({ columns: [t.grantId, t.month, t.budgetLine] })],
);

export const grantMonthReports = sqliteTable(
  "grant_month_reports",
  {
    grantId: text("grant_id").notNull().references(() => grants.grantId),
    month: text("month").notNull(),
    periodEndDate: text("period_end_date").notNull(),
    reportDueDate: text("report_due_date").notNull(),
    reportStatus: text("report_status").notNull(),
    reported: text("reported", { mode: "json" }).notNull(),
    milestoneSummaryRaw: text("milestone_summary_raw").notNull(),
    draftReportText: text("draft_report_text").notNull(),
  },
  (t) => [primaryKey({ columns: [t.grantId, t.month] })],
);

export const milestones = sqliteTable(
  "milestones",
  {
    grantId: text("grant_id").notNull(),
    month: text("month").notNull(),
    name: text("name").notNull(),
    status: text("status").notNull(),
    ownerRole: text("owner_role").notNull(),
  },
  (t) => [primaryKey({ columns: [t.grantId, t.month, t.name] })],
);

export const evidenceAssets = sqliteTable("evidence_assets", {
  recordId: text("record_id").primaryKey(),
  recordType: text("record_type").notNull(),
  grantId: text("grant_id").notNull().references(() => grants.grantId),
  donor: text("donor").notNull(),
  month: text("month").notNull(),
  district: text("district").notNull(),
  title: text("title").notNull(),
  caption: text("caption").notNull(),
  fileName: text("file_name").notNull(),
  relativePath: text("relative_path").notNull(),
  usageNote: text("usage_note").notNull(),
});

/* ---------- Ingestion audit ---------- */

export const ingestRuns = sqliteTable("ingest_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  startedAt: text("started_at").notNull(),
  finishedAt: text("finished_at"),
  files: text("files", { mode: "json" }).notNull(),
  counts: text("counts", { mode: "json" }).notNull(),
});

export const dataQualityIssues = sqliteTable(
  "data_quality_issues",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    runId: integer("run_id").notNull().references(() => ingestRuns.id),
    code: text("code").notNull(),
    severity: text("severity", { enum: ["error", "warning", "info"] }).notNull(),
    entity: text("entity").notNull(),
    month: text("month"),
    message: text("message").notNull(),
    source: text("source"),
  },
  (t) => [index("dq_run_code").on(t.runId, t.code)],
);

/* ---------- Application state (survives re-ingest) ---------- */

/**
 * Recommended actions. Text is regenerated from the rules each time; the row exists so that
 * people's status changes persist. Keyed by a stable id (month:rule:scope).
 */
export const actions = sqliteTable("actions", {
  id: text("id").primaryKey(),
  month: text("month").notNull(),
  ruleId: text("rule_id").notNull(),
  title: text("title").notNull(),
  detail: text("detail").notNull(),
  ownerRole: text("owner_role").notNull(),
  priority: text("priority", { enum: ["P1", "P2", "P3"] }).notNull(),
  dueDate: text("due_date").notNull(),
  status: text("status", { enum: ["open", "in_progress", "done", "dropped"] }).notNull().default("open"),
  linkedMetric: text("linked_metric").notNull(),
  linkedScope: text("linked_scope", { mode: "json" }).notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

/** Every generated grant section is stored with the exact facts it used, so what went to a donor can be audited. */
export const reportSnapshots = sqliteTable("report_snapshots", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  grantId: text("grant_id").notNull(),
  month: text("month").notNull(),
  factSheet: text("fact_sheet", { mode: "json" }).notNull(),
  narrative: text("narrative", { mode: "json" }).notNull(),
  provider: text("provider").notNull(),
  validation: text("validation", { mode: "json" }).notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});
