import { asc, desc } from "drizzle-orm";
import { createDb } from "@/db/client";
import * as t from "@/db/schema";
import type { GrantInputs } from "@/domain/factsheet";
import type { BudgetLineMonth, EvidenceAsset, Grade, Grant, GrantMonthReport, Month, SchoolMonthRecord, Subject } from "@/domain/types";

/**
 * Loads normalized school-month records from the database and keeps them in memory, keyed by
 * the latest ingest run. A re-ingest is picked up on the next request without a restart.
 *
 * At 6,900 school-months the whole dataset aggregates in a few milliseconds, so metrics are
 * computed in the domain layer from these records. At larger scale the same `Sums` contract
 * would come from SQL GROUP BY over `session_cells` (or a materialized monthly aggregate).
 */
let cached: { runId: number; records: SchoolMonthRecord[]; months: Month[] } | null = null;
let db: ReturnType<typeof createDb>["db"] | null = null;

export class DataNotLoadedError extends Error {
  constructor() {
    super("No data has been ingested yet. Run `npm run ingest`.");
  }
}

export async function getRecords(): Promise<{ records: SchoolMonthRecord[]; months: Month[]; runId: number }> {
  db ??= createDb().db;
  let latest: { id: number } | undefined;
  try {
    [latest] = await db.select({ id: t.ingestRuns.id }).from(t.ingestRuns).orderBy(desc(t.ingestRuns.id)).limit(1);
  } catch {
    throw new DataNotLoadedError();
  }
  if (!latest) throw new DataNotLoadedError();
  if (cached?.runId === latest.id) return cached;

  const [schools, months, cells] = await Promise.all([
    db.select().from(t.schools),
    db.select().from(t.schoolMonths),
    db.select().from(t.sessionCells),
  ]);
  const schoolByCode = new Map(schools.map((s) => [s.code, s]));
  const key = (code: string, month: string) => `${code}|${month}`;
  const cellsBy = new Map<string, typeof cells>();
  for (const c of cells) {
    const k = key(c.schoolCode, c.month);
    const list = cellsBy.get(k) ?? [];
    list.push(c);
    cellsBy.set(k, list);
  }

  const records: SchoolMonthRecord[] = months.map((m) => {
    const s = schoolByCode.get(m.schoolCode)!;
    const enrolment = { 6: 0, 7: 0, 8: 0 } as Record<Grade, number>;
    const attendance = { 6: { science: 0, math: 0 }, 7: { science: 0, math: 0 }, 8: { science: 0, math: 0 } } as Record<Grade, Record<Subject, number>>;
    for (const c of cellsBy.get(key(m.schoolCode, m.month)) ?? []) {
      enrolment[c.grade as Grade] = c.enrolled;
      attendance[c.grade as Grade][c.subject] = c.attended;
    }
    return {
      schoolCode: s.code,
      schoolName: s.name,
      district: s.district,
      block: s.block,
      month: m.month,
      submittedAt: m.submittedAt,
      conducted: m.conducted,
      evidenceSubmitted: m.evidenceSubmitted,
      declaredGrades: m.declaredGrades as Grade[],
      declaredSubjects: m.declaredSubjects as Subject[],
      enrolment,
      attendance,
      provided: {
        totalEnrolment: m.providedTotalEnrolment,
        totalAttendance: m.providedTotalAttendance,
        attendanceRate: m.providedAttendanceRate,
        riskStatus: m.providedRiskStatus,
      },
      source: { file: m.sourceFile, row: m.sourceRow },
    };
  });

  cached = { runId: latest.id, records, months: [...new Set(records.map((r) => r.month))].sort() };
  return cached;
}

let grantCache: { runId: number; data: Omit<GrantInputs, "records" | "months"> } | null = null;

/** Grants, finance, performance rows (with milestones) and evidence, plus the school records they are checked against. */
export async function getGrantInputs(): Promise<GrantInputs & { runId: number }> {
  const base = await getRecords();
  if (grantCache?.runId !== base.runId) {
    const [grantRows, districtRows, financeRows, reportRows, milestoneRows, evidenceRows] = await Promise.all([
      db!.select().from(t.grants).orderBy(asc(t.grants.grantId)),
      db!.select().from(t.grantDistricts).orderBy(asc(t.grantDistricts.grantId), asc(t.grantDistricts.position)),
      db!.select().from(t.budgetLineMonths),
      db!.select().from(t.grantMonthReports),
      db!.select().from(t.milestones),
      db!.select().from(t.evidenceAssets),
    ]);
    const grants: Grant[] = grantRows.map((g) => ({
      ...g,
      coveredDistricts: districtRows.filter((d) => d.grantId === g.grantId).map((d) => d.district),
    }));
    const reports: GrantMonthReport[] = reportRows.map((r) => ({
      grantId: r.grantId,
      month: r.month,
      periodEndDate: r.periodEndDate,
      reportDueDate: r.reportDueDate,
      reportStatus: r.reportStatus,
      coveredDistricts: grants.find((g) => g.grantId === r.grantId)?.coveredDistricts ?? [],
      reported: r.reported as GrantMonthReport["reported"],
      // Keep the order the source listed them in.
      milestones: r.milestoneSummaryRaw
        .split("|")
        .map((part) => milestoneRows.find((m) => m.grantId === r.grantId && m.month === r.month && part.trim().startsWith(`${m.name}:`)))
        .filter((m): m is (typeof milestoneRows)[number] => Boolean(m))
        .map((m) => ({ name: m.name, status: m.status, ownerRole: m.ownerRole })),
      milestoneSummaryRaw: r.milestoneSummaryRaw,
      draftReportText: r.draftReportText,
    }));
    grantCache = {
      runId: base.runId,
      data: { grants, finance: financeRows as BudgetLineMonth[], reports, evidence: evidenceRows as EvidenceAsset[] },
    };
  }
  return { records: base.records, months: base.months, runId: base.runId, ...grantCache.data };
}
