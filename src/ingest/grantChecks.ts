import { FINANCE_RATE_WARNING_PP } from "@/config/thresholds";
import { periodMonths, summariseFinance } from "@/domain/finance";
import { grantPerformance, reconcileGrantReport } from "@/domain/grant";
import {
  GRANT_WIDE_DISTRICT,
  type BudgetLineMonth,
  type DataQualityIssue,
  type EvidenceAsset,
  type Grant,
  type GrantMonthReport,
  type Month,
  type SchoolMonthRecord,
} from "@/domain/types";

interface GrantCheckInput {
  records: readonly SchoolMonthRecord[];
  months: readonly Month[];
  grants: readonly Grant[];
  finance: readonly BudgetLineMonth[];
  reports: readonly GrantMonthReport[];
  evidence: readonly EvidenceAsset[];
  /** Injected so the checks stay pure and testable. */
  fileExists: (relativePath: string) => boolean;
}

export function checkGrantData(input: GrantCheckInput): DataQualityIssue[] {
  const { records, months, grants, finance, reports, evidence, fileExists } = input;
  const issues: DataQualityIssue[] = [];
  const grantById = new Map(grants.map((g) => [g.grantId, g]));
  const knownDistricts = new Set(records.map((r) => r.district));

  for (const g of grants) {
    for (const d of g.coveredDistricts) {
      if (!knownDistricts.has(d)) {
        issues.push({ code: "GRANT_DISTRICT_UNKNOWN", severity: "error", entity: g.grantId, message: `Covered district "${d}" has no school data.` });
      }
    }
  }

  // Performance rows: recompute from school data and compare field by field.
  for (const report of reports) {
    const grant = grantById.get(report.grantId);
    if (!grant) {
      issues.push({ code: "GRANT_UNKNOWN", severity: "error", entity: report.grantId, month: report.month, message: "Performance row references a grant with no profile." });
      continue;
    }
    if (report.coveredDistricts.join(";") !== grant.coveredDistricts.join(";")) {
      issues.push({ code: "GRANT_DISTRICTS_DIFFER", severity: "error", entity: grant.grantId, month: report.month, message: "Covered districts differ between finance and performance files." });
    }
    if (!months.includes(report.month)) {
      issues.push({ code: "GRANT_MONTH_NO_SCHOOL_DATA", severity: "warning", entity: grant.grantId, month: report.month, message: "No school data for this month; performance cannot be verified." });
      continue;
    }
    const checks = reconcileGrantReport(report, grantPerformance(records, months, grant, report.month));
    const failed = checks.filter((c) => !c.ok);
    issues.push(
      failed.length
        ? {
            code: "GRANT_PERFORMANCE_MISMATCH",
            severity: "error",
            entity: grant.grantId,
            month: report.month,
            message: `Reported figures differ from school data: ${failed.map((c) => `${c.label} reported ${c.reported}, computed ${c.computed}`).join("; ")}.`,
          }
        : {
            code: "GRANT_PERFORMANCE_RECONCILED",
            severity: "info",
            entity: grant.grantId,
            month: report.month,
            message: `All ${checks.length} reported figures match a recomputation from ${checks[0].computed} school responses.`,
          },
    );
  }

  // Finance: rebuild cumulative figures from monthly spend and compare to plan.
  for (const grant of grants) {
    for (const m of periodMonths(grant.periodStart, grant.periodEnd)) {
      const summary = summariseFinance(grant, finance, m);
      if (!summary) {
        issues.push({ code: "FINANCE_MONTH_MISSING", severity: "warning", entity: grant.grantId, month: m, message: "No finance rows for this month of the grant period." });
        continue;
      }
      for (const line of summary.lines) {
        if (line.cumulativeMismatch) {
          issues.push({
            code: "FINANCE_CUMULATIVE_MISMATCH",
            severity: "warning",
            entity: grant.grantId,
            month: m,
            message: `${line.budgetLine}: reported cumulative ${line.cumulativeReported} units, running sum of monthly spend is ${line.cumulative}.`,
          });
        }
        const diffPp = Math.abs(line.rateDifference) * 100;
        if (diffPp > 0.05) {
          issues.push({
            code: "FINANCE_RATE_MISMATCH",
            severity: diffPp > FINANCE_RATE_WARNING_PP ? "warning" : "info",
            entity: grant.grantId,
            month: m,
            message: `${line.budgetLine}: reported utilization ${(line.rateReported * 100).toFixed(2)}%, recomputed ${(line.rate * 100).toFixed(2)}% (${diffPp.toFixed(2)}pp apart).`,
          });
        }
      }
      if (summary.notesContradicted) {
        issues.push({
          code: "FINANCE_NOTE_CONTRADICTED",
          severity: "warning",
          entity: grant.grantId,
          month: m,
          message: `Every budget line says "Within plan", but cumulative utilization is ${(summary.totals.rate * 100).toFixed(1)}% against ${(summary.totals.expectedRate * 100).toFixed(1)}% of the period elapsed (linear plan assumed).`,
        });
      }
    }
  }

  // Evidence: must belong to a known grant, sit inside its period and geography, and exist on disk.
  for (const e of evidence) {
    const grant = grantById.get(e.grantId);
    if (!grant) {
      issues.push({ code: "EVIDENCE_GRANT_UNKNOWN", severity: "error", entity: e.recordId, month: e.month, message: `References unknown grant ${e.grantId}.` });
      continue;
    }
    if (e.donor !== grant.donor) {
      issues.push({ code: "EVIDENCE_DONOR_MISMATCH", severity: "error", entity: e.recordId, message: `Donor "${e.donor}" does not match ${grant.grantId} (${grant.donor}).` });
    }
    if (!periodMonths(grant.periodStart, grant.periodEnd).includes(e.month)) {
      issues.push({ code: "EVIDENCE_OUTSIDE_PERIOD", severity: "warning", entity: e.recordId, month: e.month, message: `Dated outside the ${grant.grantId} period.` });
    }
    if (e.district !== GRANT_WIDE_DISTRICT && !grant.coveredDistricts.includes(e.district)) {
      issues.push({ code: "EVIDENCE_DISTRICT_NOT_COVERED", severity: "error", entity: e.recordId, message: `${e.district} is not covered by ${grant.grantId}.` });
    }
    if (!fileExists(e.relativePath)) {
      issues.push({ code: "EVIDENCE_FILE_MISSING", severity: "error", entity: e.recordId, message: `File not found: ${e.relativePath}.` });
    }
  }
  for (const grant of grants) {
    for (const m of periodMonths(grant.periodStart, grant.periodEnd)) {
      if (!evidence.some((e) => e.grantId === grant.grantId && e.month === m)) {
        issues.push({ code: "EVIDENCE_NONE_FOR_MONTH", severity: "info", entity: grant.grantId, month: m, message: "No evidence assets dated this month; reports must not imply any." });
      }
    }
  }
  return issues;
}
