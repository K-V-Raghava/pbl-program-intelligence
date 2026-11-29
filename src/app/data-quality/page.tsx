import type { Metadata } from "next";
import { Suspense } from "react";
import { getQualityReport, type IssueGroup } from "@/server/quality";

export const metadata: Metadata = { title: "Data quality · PBL Program Intelligence" };

export default function Page() {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-surface-2" aria-busy="true" aria-label="Loading data quality" />}>
      <Quality />
    </Suspense>
  );
}

/** Short names for each ingestion check. Codes stay visible for traceability. */
const LABELS: Record<string, string> = {
  DECLARED_SCOPE_NARROWER: "Attendance reported for undeclared classes or subjects",
  GRANT_PERFORMANCE_RECONCILED: "Grant figures match school data",
  GRANT_PERFORMANCE_MISMATCH: "Grant figures differ from school data",
  FINANCE_RATE_MISMATCH: "Reported utilisation rate differs from recomputed",
  FINANCE_CUMULATIVE_MISMATCH: "Cumulative spend differs from sum of monthly spend",
  FINANCE_NOTE_CONTRADICTED: "“Within plan” note contradicted by spend",
  EVIDENCE_NONE_FOR_MONTH: "No evidence assets for the month",
  HEADER_MISMATCH: "File header does not match",
  ROW_INVALID: "Row rejected",
  ATTENDANCE_EXCEEDS_ENROLMENT: "Attendance above enrolment",
  EVIDENCE_WITHOUT_PBL: "Evidence without PBL",
  MISSING_SCHOOL_MONTH: "School missing a month",
};

const SEVERITY_STYLE: Record<IssueGroup["severity"], string> = {
  error: "border-critical",
  warning: "border-serious",
  info: "border-line",
};

async function Quality() {
  const report = await getQualityReport();
  if (!report) return <p className="text-sm text-ink-2">No ingest run yet. Run <code>npm run ingest</code>.</p>;
  const { run, groups, totals } = report;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Data quality</h1>
        <p className="text-xs text-muted">
          Ingest run {run.id} · {run.startedAt.slice(0, 16).replace("T", " ")} UTC
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          ["School responses", run.counts.schoolMonths],
          ["Files", run.files.length],
          ["Errors", totals.error],
          ["Warnings", totals.warning],
          ["Info", totals.info],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-surface p-4">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="tabular mt-1 text-2xl font-semibold">{Number(value).toLocaleString("en-IN")}</dd>
          </div>
        ))}
      </dl>

      <div className="space-y-2">
        {groups.map((g) => (
          <details key={g.code} className={`rounded-xl border border-line border-l-[3px] bg-surface ${SEVERITY_STYLE[g.severity]}`}>
            <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <span className="w-16 text-xs font-medium text-muted capitalize">{g.severity}</span>
              <span className="font-medium">{LABELS[g.code] ?? g.code}</span>
              <span className="tabular text-muted">{g.count.toLocaleString("en-IN")}</span>
              <code className="ml-auto text-[11px] text-muted">{g.code}</code>
            </summary>
            <ul className="divide-y divide-line border-t border-line text-xs">
              {g.items.slice(0, 50).map((i, k) => (
                <li key={k} className="flex flex-wrap gap-x-3 px-4 py-2">
                  <span className="tabular w-44 shrink-0 text-muted">
                    {i.entity}
                    {i.month ? ` · ${i.month}` : ""}
                  </span>
                  <span className="flex-1 text-ink-2">{i.message}</span>
                  {i.source && <span className="tabular text-muted">{i.source}</span>}
                </li>
              ))}
              {g.items.length > 50 && <li className="px-4 py-2 text-muted">{(g.items.length - 50).toLocaleString("en-IN")} more</li>}
            </ul>
          </details>
        ))}
      </div>

      <details className="rounded-xl border border-line bg-surface text-xs">
        <summary className="cursor-pointer px-4 py-3 text-sm font-medium">Source files</summary>
        <ul className="divide-y divide-line border-t border-line">
          {run.files.map((f) => (
            <li key={f.file} className="flex flex-wrap justify-between gap-2 px-4 py-2">
              <span>{f.file}</span>
              <code className="text-muted">{f.sha256.slice(0, 12)}</code>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}
