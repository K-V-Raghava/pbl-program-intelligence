import { RISK_THRESHOLDS } from "@/config/thresholds";
import type { AreaAssessment } from "./assess";
import { summariseFinance, type FinanceSummary } from "./finance";
import { grantPerformance, linkedEvidence, reconcileGrantReport, type LinkedEvidence, type ReconciliationCheck } from "./grant";
import { monthLabel } from "./filters";
import { previousMonth, type Kpis } from "./metrics";
import type { Band, BudgetLineMonth, EvidenceAsset, Grant, GrantMonthReport, Milestone, Month, SchoolMonthRecord } from "./types";

export type FactKind = "rate" | "change" | "count" | "units" | "status" | "text" | "date";

/**
 * One verifiable statement of fact. Narratives may only state numbers, statuses and names that
 * appear here, and every sentence cites the fact IDs it relies on.
 */
export interface Fact {
  id: string;
  label: string;
  kind: FactKind;
  /** Rates and changes are fractions (0.935); counts and units are integers. */
  value: number | string | null;
  display: string;
  source: string;
}

export interface FactSheet {
  grant: Grant;
  month: Month;
  monthLabel: string;
  prevMonth: Month | null;
  facts: Record<string, Fact>;
  assessment: AreaAssessment;
  kpis: Kpis;
  previous: Kpis | null;
  byDistrict: { district: string; kpis: Kpis; status: Band; factId: string }[];
  finance: FinanceSummary | null;
  milestones: Milestone[];
  evidence: LinkedEvidence[];
  report: GrantMonthReport | null;
  reconciliation: ReconciliationCheck[];
  /** Data caveats a reader of the report should see (never hidden from the fact panel). */
  caveats: string[];
  /** Names a narrative may mention: grant, donor, covered districts, evidence IDs. */
  allowedNames: { districts: string[]; evidenceIds: string[]; grantName: string; donor: string };
}

export interface GrantInputs {
  records: readonly SchoolMonthRecord[];
  months: readonly Month[];
  grants: readonly Grant[];
  finance: readonly BudgetLineMonth[];
  reports: readonly GrantMonthReport[];
  evidence: readonly EvidenceAsset[];
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const ppAbs = (x: number) => `${Math.abs(x * 100).toFixed(1)}pp`;
const n = (x: number) => x.toLocaleString("en-IN");
export const districtFactId = (district: string) => `ATT_${district.replace(/^District\s+/, "DISTRICT_").replace(/\W+/g, "_").toUpperCase()}`;

/** Assemble every fact a grant report section for `month` may use. Pure and deterministic. */
export function buildFactSheet(input: GrantInputs, grantId: string, month: Month): FactSheet {
  const grant = input.grants.find((g) => g.grantId === grantId);
  if (!grant) throw new Error(`Unknown grant ${grantId}`);
  const perf = grantPerformance(input.records, input.months, grant, month);
  const k = perf.kpis;
  const prev = perf.previous;
  const report = input.reports.find((r) => r.grantId === grantId && r.month === month) ?? null;
  const finance = summariseFinance(grant, input.finance, month);
  const evidence = linkedEvidence(input.evidence, grant, month);
  const reconciliation = report ? reconcileGrantReport(report, perf) : [];
  const prevMonth = perf.previous ? previousMonth(input.months, month) : null;

  const facts: Record<string, Fact> = {};
  const add = (f: Fact) => {
    facts[f.id] = f;
  };
  const schoolSource = `Recomputed from ${n(k.totalSchools)} school responses, ${monthLabel(month)}`;

  add({ id: "SCHOOLS", label: "Schools reporting", kind: "count", value: k.totalSchools, display: n(k.totalSchools), source: schoolSource });
  add({ id: "PART_SCHOOLS", label: "Schools that ran PBL", kind: "count", value: k.participatingSchools, display: n(k.participatingSchools), source: schoolSource });
  add({ id: "PART_RATE", label: "PBL participation rate", kind: "rate", value: k.participationRate, display: pct(k.participationRate ?? 0), source: schoolSource });
  add({ id: "EVID_SCHOOLS", label: "Schools that submitted evidence", kind: "count", value: k.evidenceSchools, display: n(k.evidenceSchools), source: schoolSource });
  add({ id: "EVID_RATE", label: "Evidence submission rate", kind: "rate", value: k.evidenceRate, display: pct(k.evidenceRate ?? 0), source: schoolSource });
  add({ id: "EVID_OF_PART", label: "Evidence rate among schools that ran PBL", kind: "rate", value: k.evidenceRateOfParticipating, display: pct(k.evidenceRateOfParticipating ?? 0), source: schoolSource });
  add({ id: "ENROLMENT", label: "Enrolment, Classes 6–8", kind: "count", value: k.totalEnrolment, display: n(k.totalEnrolment), source: schoolSource });
  add({ id: "REACHED", label: "Students in schools that ran PBL", kind: "count", value: k.studentsReached, display: n(k.studentsReached), source: schoolSource });
  add({ id: "ATT_SESSIONS", label: "Student-sessions attended", kind: "count", value: k.attendedSessions, display: n(k.attendedSessions), source: schoolSource });
  add({ id: "ATT_POSSIBLE", label: "Possible student-sessions", kind: "count", value: k.possibleSessions, display: n(k.possibleSessions), source: schoolSource });
  add({ id: "ATT_RATE", label: "Attendance rate", kind: "rate", value: k.attendanceRate, display: pct(k.attendanceRate ?? 0), source: schoolSource });
  add({ id: "ATT_PART_RATE", label: "Attendance in schools that ran PBL", kind: "rate", value: k.attendanceRateParticipating, display: pct(k.attendanceRateParticipating ?? 0), source: schoolSource });

  if (prev && prevMonth) {
    const changeSource = `${monthLabel(month)} minus ${monthLabel(prevMonth)}, both recomputed from school responses`;
    for (const [id, label, now, before] of [
      ["PART_CHANGE", "Change in PBL participation", k.participationRate, prev.participationRate],
      ["EVID_CHANGE", "Change in evidence submission", k.evidenceRate, prev.evidenceRate],
      ["ATT_CHANGE", "Change in attendance", k.attendanceRate, prev.attendanceRate],
    ] as const) {
      if (now === null || before === null) continue;
      const v = now - before;
      add({ id, label, kind: "change", value: v, display: `${v >= 0 ? "+" : "−"}${ppAbs(v)}`, source: changeSource });
    }
  }

  const a = perf.assessment;
  const weakest = a.indicators.find((i) => i.key === a.weakest);
  add({
    id: "STATUS",
    label: "Grant status (weakest indicator)",
    kind: "status",
    value: a.status,
    display: a.status,
    source: `Band of the weakest indicator; thresholds ${pct(RISK_THRESHOLDS.onTrack)} / ${pct(RISK_THRESHOLDS.behind)} / ${pct(RISK_THRESHOLDS.atRisk)}`,
  });
  if (weakest) add({ id: "WEAKEST", label: "Weakest indicator", kind: "text", value: weakest.label, display: weakest.label, source: "Risk engine" });
  for (const [id, label, v] of [
    ["THRESHOLD_ON_TRACK", "On Track threshold", RISK_THRESHOLDS.onTrack],
    ["THRESHOLD_BEHIND", "Behind threshold", RISK_THRESHOLDS.behind],
    ["THRESHOLD_AT_RISK", "At Risk threshold", RISK_THRESHOLDS.atRisk],
  ] as const) {
    add({ id, label, kind: "rate", value: v, display: pct(v), source: "Program risk thresholds (config)" });
  }

  const byDistrict = perf.byDistrict.map((d) => {
    const id = districtFactId(d.district);
    add({
      id,
      label: `${d.district} attendance`,
      kind: "rate",
      value: d.kpis.attendanceRate,
      display: pct(d.kpis.attendanceRate ?? 0),
      source: `Recomputed from ${n(d.kpis.totalSchools)} school responses in ${d.district}`,
    });
    return { district: d.district, kpis: d.kpis, status: d.assessment.status, factId: id };
  });

  const caveats: string[] = [];
  if (finance) {
    const finSource = "Finance file; cumulative figures recomputed from monthly spend";
    add({ id: "FIN_APPROVED", label: "Approved budget", kind: "units", value: finance.totals.approved, display: `${n(finance.totals.approved)} units`, source: finSource });
    add({ id: "FIN_UTILISED", label: "Cumulative utilisation", kind: "units", value: finance.totals.cumulative, display: `${n(finance.totals.cumulative)} units`, source: finSource });
    add({ id: "FIN_MONTH", label: `Spend in ${monthLabel(month)}`, kind: "units", value: finance.totals.monthlyUtilised, display: `${n(finance.totals.monthlyUtilised)} units`, source: finSource });
    add({ id: "FIN_RATE", label: "Cumulative utilisation rate", kind: "rate", value: finance.totals.rate, display: pct(finance.totals.rate), source: finSource });
    add({
      id: "FIN_EXPECTED",
      label: "Grant period elapsed",
      kind: "rate",
      value: finance.totals.expectedRate,
      display: pct(finance.totals.expectedRate),
      source: `${finance.monthsElapsed} of ${finance.monthsTotal} months; linear spend plan assumed`,
    });
    add({ id: "FIN_VARIANCE", label: "Utilisation vs time elapsed", kind: "change", value: finance.totals.variance, display: `${finance.totals.variance >= 0 ? "+" : "−"}${ppAbs(finance.totals.variance)}`, source: finSource });
    add({ id: "FIN_UNSPENT", label: "Unspent balance", kind: "units", value: finance.totals.unspent, display: `${n(finance.totals.unspent)} units`, source: finSource });
    const mismatched = finance.lines.filter((l) => l.cumulativeMismatch || Math.abs(l.rateDifference) > 0.0005);
    if (mismatched.length) {
      caveats.push(
        `${mismatched.length} of ${finance.lines.length} budget lines report cumulative figures or rates that differ from the running sum of monthly spend; recomputed values are used.`,
      );
    }
    if (finance.notesContradicted) {
      caveats.push(
        `Every budget line is noted "Within plan", but utilisation is ${pct(finance.totals.rate)} with ${pct(finance.totals.expectedRate)} of the period elapsed. The note is not repeated in the report.`,
      );
    }
  } else {
    caveats.push("No finance rows for this month.");
  }

  const milestones = report?.milestones ?? [];
  milestones.forEach((m, i) => {
    add({ id: `MILESTONE_${i + 1}`, label: m.name, kind: "text", value: m.status, display: `${m.status} (${m.ownerRole})`, source: "Grant performance file, milestone summary" });
  });
  if (report) {
    add({ id: "REPORT_DUE", label: "Report due date", kind: "date", value: report.reportDueDate, display: report.reportDueDate, source: "Grant performance file" });
    add({ id: "REPORT_STATUS", label: "Report status", kind: "text", value: report.reportStatus, display: report.reportStatus, source: "Grant performance file" });
    const failed = reconciliation.filter((c) => !c.ok);
    if (failed.length) caveats.push(`Reported figures differ from school data on: ${failed.map((c) => c.label).join(", ")}. Recomputed figures are used.`);
  } else {
    caveats.push("No grant performance row for this month; milestones and report status are unavailable.");
  }

  add({ id: "EVIDENCE_COUNT", label: "Linked evidence assets", kind: "count", value: evidence.length, display: n(evidence.length), source: "Evidence index, same grant, within period, up to this month" });
  if (!evidence.length) caveats.push("No evidence assets are linked for this period. The report says so rather than implying any.");
  if (evidence.length) caveats.push("All linked evidence and media assets are synthetic (assessment use only), as their usage notes state.");

  return {
    grant,
    month,
    monthLabel: monthLabel(month),
    prevMonth,
    facts,
    assessment: a,
    kpis: k,
    previous: prev,
    byDistrict,
    finance,
    milestones,
    evidence,
    report,
    reconciliation,
    caveats,
    allowedNames: {
      districts: grant.coveredDistricts,
      evidenceIds: evidence.map((e) => e.asset.recordId),
      grantName: grant.grantName,
      donor: grant.donor,
    },
  };
}

/** Months a grant report can be built for: inside the grant period and with school data. */
export function reportableMonths(grant: Grant, months: readonly Month[]): Month[] {
  const start = grant.periodStart.slice(0, 7);
  const end = grant.periodEnd.slice(0, 7);
  return months.filter((m) => m >= start && m <= end);
}
