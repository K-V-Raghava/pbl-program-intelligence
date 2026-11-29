import Image from "next/image";
import Link from "next/link";
import { Card } from "@/components/Card";
import { CopyButton } from "@/components/CopyButton";
import { GrantPicker } from "@/components/GrantPicker";
import { direction, KpiTile } from "@/components/KpiTile";
import { StatusBadge } from "@/components/StatusBadge";
import { buildFactSheet, reportableMonths, type FactSheet } from "@/domain/factsheet";
import { monthLabel } from "@/domain/filters";
import { generateReport, type GeneratedReport } from "@/domain/narrative/generate";
import { narrativeToMarkdown } from "@/domain/narrative/template";
import type { NarrativeSentence } from "@/domain/narrative/types";
import { validateText, type ValidationResult } from "@/domain/narrative/validate";
import { int, pct, pp } from "@/lib/format";
import { createLlmProvider, llmAvailable } from "@/server/llm-provider";
import { DataNotLoadedError, getGrantInputs } from "@/server/repository";
import { listSnapshots } from "@/server/snapshots";
import { ReportTools } from "./report-tools";

type SearchParams = PageProps<"/grants">["searchParams"];
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function GrantReport({ searchParams }: { searchParams: SearchParams }) {
  let input;
  try {
    input = await getGrantInputs();
  } catch (err) {
    if (err instanceof DataNotLoadedError) {
      return <p className="text-sm text-ink-2">No data loaded yet. Run <code>npm run ingest</code>, then reload.</p>;
    }
    throw err;
  }
  const params = await searchParams;
  const grant = input.grants.find((g) => g.grantId === first(params.grant)) ?? input.grants[0];
  const months = reportableMonths(grant, input.months);
  const month = months.includes(first(params.month) ?? "") ? first(params.month)! : months.at(-1)!;

  const sheet = buildFactSheet(input, grant.grantId, month);
  // Template by default. AI only when enabled on the server and requested; its output is claim-checked.
  const aiOn = first(params.ai) === "on" && llmAvailable();
  const report = await generateReport(sheet, aiOn ? createLlmProvider() : null);
  const saved = (await listSnapshots(grant.grantId, month)).map((s) => ({
    id: s.id,
    provider: s.provider,
    ok: Boolean((s.validation as { ok?: boolean }).ok),
    createdAt: s.createdAt,
  }));
  const tools = <ReportTools grantId={grant.grantId} month={month} aiAvailable={llmAvailable()} aiOn={aiOn} saved={saved} />;
  const markdown = narrativeToMarkdown(report.narrative, sheet);
  const draftCheck = sheet.report ? validateText(sheet.report.draftReportText, sheet) : null;

  const pickerGrants = input.grants.map((g) => ({
    id: g.grantId,
    label: `${g.grantName} (${g.donor})`,
    months: reportableMonths(g, input.months).map((m) => ({ value: m, label: monthLabel(m) })),
  }));

  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <div>
          <p className="text-xs text-muted">Grant report</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {grant.grantName} <span className="font-normal text-ink-2">· {sheet.monthLabel}</span>
          </h1>
          <p className="mt-1 text-sm text-ink-2">
            {grant.donor} · {grant.periodStart} to {grant.periodEnd} · {grant.coveredDistricts.join(", ")}
          </p>
        </div>
        <GrantPicker grants={pickerGrants} grantId={grant.grantId} month={month} />
        <StatusStrip sheet={sheet} />
      </header>

      {sheet.caveats.length > 0 && (
        <div className="rounded-lg border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-ink-2">
          <p className="mb-1 font-medium text-ink">Data notes for this report</p>
          <ul className="list-disc space-y-0.5 pl-4">
            {sheet.caveats.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}

      <section aria-label="Outcomes" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <OutcomeTiles sheet={sheet} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <ReportCard sheet={sheet} report={report} markdown={markdown} tools={tools} />
        <div className="space-y-6">
          <DistrictCard sheet={sheet} />
          <MilestoneCard sheet={sheet} />
        </div>
      </div>

      <FinanceCard sheet={sheet} />
      <EvidenceCard sheet={sheet} />
      {draftCheck && sheet.report && <DraftCheckCard draft={sheet.report.draftReportText} result={draftCheck} />}
    </div>
  );
}

/* ---------- facts ---------- */

function StatusStrip({ sheet }: { sheet: FactSheet }) {
  const recon = sheet.reconciliation;
  const ok = recon.length > 0 && recon.every((c) => c.ok);
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
      <span className="flex items-center gap-2">
        <span className="text-xs text-muted">Grant status</span>
        <StatusBadge band={sheet.assessment.status} size="md" />
      </span>
      {sheet.report && (
        <>
          <span className="flex items-center gap-2">
            <span className="text-xs text-muted">Report</span>
            <span className="font-medium">{sheet.report.reportStatus}</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="text-xs text-muted">Due</span>
            <span className="tabular font-medium">{sheet.report.reportDueDate}</span>
          </span>
        </>
      )}
      <span className="flex items-center gap-2" title={recon.map((c) => `${c.label}: reported ${c.reported}, computed ${c.computed}`).join("\n")}>
        <span className="text-xs text-muted">Reconciliation</span>
        <span className={`font-medium ${ok ? "text-delta-up" : "text-delta-down"}`}>
          {recon.length === 0
            ? "No reported row to check"
            : ok
              ? `✓ All ${recon.length} reported figures match the school data`
              : `✗ ${recon.filter((c) => !c.ok).length} of ${recon.length} reported figures differ`}
        </span>
      </span>
    </div>
  );
}

function OutcomeTiles({ sheet }: { sheet: FactSheet }) {
  const k = sheet.kpis;
  const vs = sheet.prevMonth ? `vs ${monthLabel(sheet.prevMonth, "short")}` : undefined;
  const ind = Object.fromEntries(sheet.assessment.indicators.map((i) => [i.key, i]));
  return (
    <>
      <KpiTile
        label="Schools running PBL"
        value={pct(k.participationRate)}
        band={ind.participation.band}
        delta={pp(ind.participation.change)}
        deltaDirection={direction(ind.participation.change)}
        deltaLabel={vs}
        detail={`${int(k.participatingSchools)} of ${int(k.totalSchools)} schools`}
      />
      <KpiTile
        label="Evidence submitted"
        value={pct(k.evidenceRate)}
        band={ind.evidence.band}
        delta={pp(ind.evidence.change)}
        deltaDirection={direction(ind.evidence.change)}
        deltaLabel={vs}
        detail={`${int(k.evidenceSchools)} schools · ${pct(k.evidenceRateOfParticipating)} of those that ran PBL`}
      />
      <KpiTile
        label="Attendance"
        value={pct(k.attendanceRate)}
        band={ind.attendance.band}
        delta={pp(ind.attendance.change)}
        deltaDirection={direction(ind.attendance.change)}
        deltaLabel={vs}
        detail={`${int(k.attendedSessions)} of ${int(k.possibleSessions)} possible student-sessions`}
      />
      <KpiTile
        label="Students reached"
        value={int(k.studentsReached)}
        detail={`of ${int(k.totalEnrolment)} enrolled in Classes 6–8 across ${int(k.totalSchools)} schools`}
      />
    </>
  );
}

function DistrictCard({ sheet }: { sheet: FactSheet }) {
  return (
    <Card title="Covered districts" subtitle="Weakest attendance first">
      <table className="tabular w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            <th className="py-1.5 pr-2 font-medium">District</th>
            <th className="py-1.5 pr-2 text-right font-medium">Schools</th>
            <th className="py-1.5 pr-2 text-right font-medium">Particip.</th>
            <th className="py-1.5 pr-2 text-right font-medium">Evidence</th>
            <th className="py-1.5 pr-2 text-right font-medium">Attend.</th>
            <th className="py-1.5 font-medium">Status</th>
          </tr>
        </thead>
        <tbody>
          {sheet.byDistrict.map((d) => (
            <tr key={d.district} className="border-b border-line last:border-0">
              <td className="py-2 pr-2">
                <Link href={`/?district=${encodeURIComponent(d.district)}&month=${sheet.month}`} className="font-medium text-accent-ink hover:underline">
                  {d.district}
                </Link>
              </td>
              <td className="py-2 pr-2 text-right">{int(d.kpis.totalSchools)}</td>
              <td className="py-2 pr-2 text-right">{pct(d.kpis.participationRate)}</td>
              <td className="py-2 pr-2 text-right">{pct(d.kpis.evidenceRate)}</td>
              <td className="py-2 pr-2 text-right font-medium">{pct(d.kpis.attendanceRate)}</td>
              <td className="py-2">
                <StatusBadge band={d.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

function MilestoneCard({ sheet }: { sheet: FactSheet }) {
  return (
    <Card title="Milestones" subtitle="As recorded in the grant performance file">
      {sheet.milestones.length === 0 ? (
        <p className="text-sm text-ink-2">No milestones recorded for this month.</p>
      ) : (
        <ul className="space-y-2.5">
          {sheet.milestones.map((m) => (
            <li key={m.name} className="flex items-start justify-between gap-3 text-sm">
              <div>
                <div className="font-medium">{m.name}</div>
                <div className="text-xs text-muted">Owner: {m.ownerRole}</div>
              </div>
              <MilestoneStatus status={m.status} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function MilestoneStatus({ status }: { status: string }) {
  if (status === "Completed") return <StatusBadge band="On Track" label="Completed" />;
  if (status === "At Risk") return <StatusBadge band="At Risk" />;
  return <span className="text-xs font-medium">{status}</span>;
}

function FinanceCard({ sheet }: { sheet: FactSheet }) {
  const f = sheet.finance;
  if (!f) return null;
  return (
    <Card
      title="Finance utilisation"
      subtitle={`Budget units (not currency). Cumulative figures recomputed from monthly spend; ${f.monthsElapsed} of ${f.monthsTotal} months elapsed.`}
    >
      <div className="mb-5 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <div className="mb-1.5 flex items-baseline justify-between text-sm">
            <span>
              <span className="text-[22px] font-semibold">{pct(f.totals.rate)}</span>
              <span className="ml-2 text-ink-2">
                {int(f.totals.cumulative)} of {int(f.totals.approved)} units utilised
              </span>
            </span>
          </div>
          <div className="relative h-2.5 rounded-full bg-surface-2" role="img" aria-label={`Utilised ${pct(f.totals.rate)} against ${pct(f.totals.expectedRate)} of the period elapsed`}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, f.totals.rate * 100)}%` }} />
            <div className="absolute -top-1 h-4.5 w-0.5 rounded bg-ink" style={{ left: `calc(${Math.min(100, f.totals.expectedRate * 100)}% - 1px)` }} />
          </div>
          <div className="mt-1.5 text-xs text-muted">
            Marker: {pct(f.totals.expectedRate)} of the grant period elapsed (linear plan assumed) · {f.totals.variance < 0 ? "behind" : "ahead of"} plan by{" "}
            {pp(Math.abs(f.totals.variance)).replace("+", "")}
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-4 text-sm sm:text-right">
          <div>
            <dt className="text-xs text-muted">This month</dt>
            <dd className="tabular font-medium">{int(f.totals.monthlyUtilised)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">Monthly spend</dt>
            <dd className="tabular font-medium">{f.burn.map((b) => int(b.units)).join(" → ")}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{f.isFinalMonth ? "Unspent at close" : "Remaining"}</dt>
            <dd className="tabular font-medium">{int(f.totals.unspent)}</dd>
          </div>
        </dl>
      </div>
      <div className="overflow-x-auto">
        <table className="tabular w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="py-1.5 pr-3 font-medium">Budget line</th>
              <th className="py-1.5 pr-3 text-right font-medium">Approved</th>
              <th className="py-1.5 pr-3 text-right font-medium">This month</th>
              <th className="py-1.5 pr-3 text-right font-medium">Cumulative</th>
              <th className="py-1.5 pr-3 text-right font-medium">Utilised</th>
              <th className="py-1.5 font-medium">File says</th>
            </tr>
          </thead>
          <tbody>
            {f.lines.map((l) => {
              const rateOff = Math.abs(l.rateDifference) > 0.0005;
              return (
                <tr key={l.budgetLine} className="border-b border-line last:border-0">
                  <td className="py-2 pr-3">{l.budgetLine}</td>
                  <td className="py-2 pr-3 text-right">{int(l.approved)}</td>
                  <td className="py-2 pr-3 text-right">{int(l.monthlyUtilised)}</td>
                  <td className="py-2 pr-3 text-right">{int(l.cumulative)}</td>
                  <td className="py-2 pr-3 text-right font-medium">{pct(l.rate)}</td>
                  <td className="py-2 text-xs">
                    {l.cumulativeMismatch || rateOff ? (
                      <span className="text-delta-down">
                        {l.cumulativeMismatch && `cumulative ${l.cumulativeReported}`}
                        {l.cumulativeMismatch && rateOff && " · "}
                        {rateOff && `${pct(l.rateReported)} (${pp(l.rateDifference)})`}
                      </span>
                    ) : (
                      <span className="text-muted">matches</span>
                    )}
                    <span className="text-muted"> · “{l.note}”</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function EvidenceCard({ sheet }: { sheet: FactSheet }) {
  return (
    <Card
      title="Linked evidence and media"
      subtitle="Same grant, dated within the grant period up to this month, from a covered district or grant-wide. All assets are synthetic."
    >
      {sheet.evidence.length === 0 ? (
        <p className="text-sm text-ink-2">No evidence assets are linked for {sheet.monthLabel}. The report says so instead of implying any.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sheet.evidence.map(({ asset, scope, sameMonth }) => (
            <li key={asset.recordId} className="overflow-hidden rounded-lg border border-line">
              <Image
                src={`/evidence/${asset.relativePath}`}
                alt={asset.caption}
                width={600}
                height={400}
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                className="aspect-[3/2] w-full bg-surface-2 object-cover"
              />
              <div className="space-y-1.5 p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="tabular font-semibold text-ink">{asset.recordId}</span>
                  <span className="rounded border border-line px-1.5 py-px text-[10px] font-medium text-muted">Synthetic</span>
                </div>
                <div className="font-medium text-ink">{asset.title}</div>
                <div className="text-muted">
                  {asset.recordType.replace("_", " ")} · {scope === "grant-wide" ? "grant-wide" : asset.district} · {monthLabel(asset.month, "short")}
                  {!sameMonth && " (earlier month)"}
                </div>
                <p className="leading-relaxed text-ink-2">{asset.caption}</p>
                <p className="text-muted italic">{asset.usageNote}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------- generated section ---------- */

function ReportCard({ sheet, report, markdown, tools }: { sheet: FactSheet; report: GeneratedReport; markdown: string; tools?: React.ReactNode }) {
  const n = report.narrative;
  const v = report.validation;
  // Footnote numbers in order of first citation.
  const order: string[] = [];
  for (const sec of n.sections) for (const s of sec.sentences) for (const c of s.citations) if (!order.includes(c)) order.push(c);
  const num = (id: string) => order.indexOf(id) + 1;

  return (
    <Card
      id="report-section"
      title="Report-ready grant section"
      subtitle={
        <>
          Written by{" "}
          <span className="font-medium text-ink-2">{n.provider === "template" ? "the deterministic template (AI off)" : `an AI model (${n.model ?? "LLM"})`}</span> from
          the facts on this page. <span className="rounded bg-surface-2 px-1 font-medium text-ink">Highlighted</span> figures are computed facts; footnotes give
          their source.
        </>
      }
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {tools}
          <CopyButton text={markdown} />
        </div>
      }
    >
      <ValidationBanner v={v} />
      {report.fallback && <p className="mt-2 text-xs text-delta-down">{report.fallback.reason}</p>}
      <div className="mt-4 space-y-5">
        {n.sections.map((sec) => (
          <div key={sec.heading}>
            <h3 className="mb-1.5 text-[13px] font-semibold tracking-wide text-ink-2 uppercase">{sec.heading}</h3>
            <div className="space-y-1.5 text-[15px] leading-relaxed">
              {sec.sentences.map((s, i) => (
                <Sentence key={i} s={s} sheet={sheet} num={num} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <details className="mt-6 border-t border-line pt-4 text-xs" open>
        <summary className="cursor-pointer font-semibold text-ink">Sources ({order.length})</summary>
        <ol className="mt-2 space-y-1">
          {order.map((id) => {
            const f = sheet.facts[id];
            const e = sheet.evidence.find((x) => x.asset.recordId === id);
            return (
              <li key={id} id={`src-${id}`} className="flex gap-2 text-ink-2">
                <span className="tabular w-5 shrink-0 text-right text-muted">{num(id)}.</span>
                {f ? (
                  <span>
                    <span className="font-medium text-ink">{f.label}</span> {f.display} — {f.source}
                  </span>
                ) : e ? (
                  <span>
                    <span className="font-medium text-ink">{id}</span> {e.asset.title} ({e.asset.relativePath}) — {e.asset.usageNote}
                  </span>
                ) : (
                  <span>{id}</span>
                )}
              </li>
            );
          })}
        </ol>
      </details>
    </Card>
  );
}

function Sentence({ s, sheet, num }: { s: NarrativeSentence; sheet: FactSheet; num: (id: string) => number }) {
  // Highlight the cited facts' values (and unsigned forms of changes) so computed figures stand out from prose.
  const needles = new Set<string>();
  for (const c of s.citations) {
    const f = sheet.facts[c];
    if (!f) continue;
    needles.add(f.display);
    needles.add(f.display.replace(/^[+−-]/, ""));
  }
  const list = [...needles].filter((x) => x.length > 0).sort((a, b) => b.length - a.length);
  const parts = list.length ? s.text.split(new RegExp(`(${list.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`)) : [s.text];

  return (
    <p className={s.kind === "explanation" ? "border-l-2 border-accent pl-3 text-ink-2" : ""}>
      {s.kind === "explanation" && <span className="mr-1.5 text-[11px] font-semibold tracking-wide text-accent-ink uppercase">Interpretation</span>}
      {parts.map((p, i) =>
        list.includes(p) ? (
          <mark key={i} className="rounded bg-surface-2 px-0.5 font-medium text-ink">
            {p}
          </mark>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
      {s.citations.length > 0 && (
        <sup className="ml-0.5 text-[10px] text-muted">
          {s.citations.map((c, i) => (
            <a key={c} href={`#src-${c}`} className="hover:text-accent-ink" title={sheet.facts[c]?.label ?? c}>
              {i > 0 && ","}
              {num(c)}
            </a>
          ))}
        </sup>
      )}
    </p>
  );
}

function ValidationBanner({ v }: { v: ValidationResult }) {
  const errors = v.issues.filter((i) => i.severity === "error");
  const warnings = v.issues.filter((i) => i.severity === "warning");
  return (
    <div className={`rounded-lg px-3 py-2 text-xs ${errors.length ? "bg-surface-2 text-delta-down" : "bg-surface-2 text-ink-2"}`}>
      <span className={`font-semibold ${errors.length ? "" : "text-delta-up"}`}>{errors.length ? `✗ Claim check failed` : "✓ Claim check passed"}</span>
      <span className="ml-2">
        {v.checked.numbers} numbers, {v.checked.statusClaims} status claims and {v.checked.entities} names or IDs checked against the facts
        {warnings.length > 0 && ` · ${warnings.length} warning${warnings.length === 1 ? "" : "s"}`}
      </span>
      {v.issues.length > 0 && (
        <ul className="mt-1.5 list-disc space-y-0.5 pl-4">
          {v.issues.map((i, k) => (
            <li key={k}>
              <span className="font-medium">{i.code}</span>: {i.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DraftCheckCard({ draft, result }: { draft: string; result: ValidationResult }) {
  return (
    <Card
      title="Draft text shipped in the source file"
      subtitle="Checked with the same claim checker as generated text. It is not used in the report above."
    >
      <blockquote className="border-l-2 border-line pl-3 text-sm leading-relaxed text-ink-2">{draft}</blockquote>
      <div className="mt-3">
        <ValidationBanner v={result} />
      </div>
    </Card>
  );
}
