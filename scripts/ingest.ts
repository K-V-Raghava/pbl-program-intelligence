/**
 * npm run ingest
 *
 * Reads the raw CSVs, validates and normalizes them, runs every data-quality and reconciliation
 * check, then replaces the source tables in one transaction. Application state (actions, report
 * snapshots) is left untouched, so re-running is safe.
 *
 * A header mismatch in any file aborts the load and keeps the previous data: a reworded survey
 * must never land in the wrong columns. Individual bad rows are skipped and reported.
 */
import { lt } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { createDb, DATABASE_URL } from "@/db/client";
import * as t from "@/db/schema";
import { loadDataset } from "@/ingest/dataset";
import { GRADES, SUBJECTS } from "@/domain/types";

function chunks<T>(rows: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

async function main() {
  const startedAt = new Date().toISOString();
  const data = loadDataset();

  const fatal = data.issues.filter((i) => i.code === "HEADER_MISMATCH" || i.code === "CSV_UNPARSEABLE");
  if (fatal.length) {
    for (const i of fatal) console.error(`✗ ${i.entity}: ${i.message}`);
    console.error("Aborted: no data was changed.");
    process.exit(1);
  }

  const { db, client } = createDb();
  await migrate(db, { migrationsFolder: "drizzle" });

  const schoolRows = new Map<string, typeof t.schools.$inferInsert>();
  for (const r of data.records) {
    schoolRows.set(r.schoolCode, { code: r.schoolCode, name: r.schoolName, district: r.district, block: r.block });
  }

  const counts = {
    schools: schoolRows.size,
    schoolMonths: data.records.length,
    sessionCells: data.records.length * GRADES.length * SUBJECTS.length,
    grants: data.grants.length,
    budgetLineMonths: data.finance.length,
    grantMonthReports: data.grantReports.length,
    evidenceAssets: data.evidence.length,
    issues: data.issues.length,
  };

  await db.transaction(async (tx) => {
    // Children first, then parents.
    for (const table of [t.sessionCells, t.schoolMonths, t.schools, t.milestones, t.grantMonthReports, t.budgetLineMonths, t.evidenceAssets, t.grantDistricts, t.grants]) {
      await tx.delete(table);
    }

    for (const c of chunks([...schoolRows.values()], 500)) await tx.insert(t.schools).values(c);

    const sm = data.records.map((r) => ({
      schoolCode: r.schoolCode,
      month: r.month,
      submittedAt: r.submittedAt,
      conducted: r.conducted,
      evidenceSubmitted: r.evidenceSubmitted,
      declaredGrades: r.declaredGrades,
      declaredSubjects: r.declaredSubjects,
      providedTotalEnrolment: r.provided.totalEnrolment,
      providedTotalAttendance: r.provided.totalAttendance,
      providedAttendanceRate: r.provided.attendanceRate,
      providedRiskStatus: r.provided.riskStatus,
      sourceFile: r.source.file,
      sourceRow: r.source.row,
    }));
    for (const c of chunks(sm, 500)) await tx.insert(t.schoolMonths).values(c);

    const cells = data.records.flatMap((r) =>
      GRADES.flatMap((grade) =>
        SUBJECTS.map((subject) => ({
          schoolCode: r.schoolCode,
          month: r.month,
          grade,
          subject,
          enrolled: r.enrolment[grade],
          attended: r.attendance[grade][subject],
        })),
      ),
    );
    for (const c of chunks(cells, 1000)) await tx.insert(t.sessionCells).values(c);

    await tx.insert(t.grants).values(
      data.grants.map((g) => ({ grantId: g.grantId, donor: g.donor, grantName: g.grantName, periodStart: g.periodStart, periodEnd: g.periodEnd })),
    );
    await tx.insert(t.grantDistricts).values(
      data.grants.flatMap((g) => g.coveredDistricts.map((district, position) => ({ grantId: g.grantId, district, position }))),
    );
    await tx.insert(t.budgetLineMonths).values(data.finance);
    await tx.insert(t.grantMonthReports).values(
      data.grantReports.map((r) => ({
        grantId: r.grantId,
        month: r.month,
        periodEndDate: r.periodEndDate,
        reportDueDate: r.reportDueDate,
        reportStatus: r.reportStatus,
        reported: r.reported,
        milestoneSummaryRaw: r.milestoneSummaryRaw,
        draftReportText: r.draftReportText,
      })),
    );
    const ms = data.grantReports.flatMap((r) => r.milestones.map((m) => ({ grantId: r.grantId, month: r.month, ...m })));
    if (ms.length) await tx.insert(t.milestones).values(ms);
    if (data.evidence.length) await tx.insert(t.evidenceAssets).values(data.evidence);

    const [run] = await tx
      .insert(t.ingestRuns)
      .values({ startedAt, finishedAt: new Date().toISOString(), files: data.files, counts })
      .returning({ id: t.ingestRuns.id });
    for (const c of chunks(data.issues, 500)) {
      await tx.insert(t.dataQualityIssues).values(c.map((i) => ({ runId: run.id, ...i })));
    }
    // Keep issue detail for the last few runs only; run metadata is kept as an audit trail.
    await tx.delete(t.dataQualityIssues).where(lt(t.dataQualityIssues.runId, run.id - 4));
  });
  client.close();

  // Console report
  console.log(`✓ Loaded into ${DATABASE_URL}`);
  for (const [k, v] of Object.entries(counts)) console.log(`  ${k.padEnd(18)} ${v.toLocaleString("en-IN")}`);
  const grouped = new Map<string, number>();
  for (const i of data.issues) grouped.set(`${i.severity.padEnd(7)} ${i.code}`, (grouped.get(`${i.severity.padEnd(7)} ${i.code}`) ?? 0) + 1);
  console.log("\nData-quality checks:");
  for (const [k, v] of [...grouped].sort()) console.log(`  ${k.padEnd(40)} ${v}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
