import Link from "next/link";
import { ExportBar } from "@/components/ExportBar";
import { ScopePicker } from "@/components/ScopePicker";
import { StatusBadge } from "@/components/StatusBadge";
import { filterOptions, filterToQuery, monthLabel, parseFilter } from "@/domain/filters";
import { buildSummary, schoolListsToCsv, SCHOOL_LISTS, summaryToMarkdown, type SchoolListKey, type SummaryItem } from "@/domain/summary";
import { pct } from "@/lib/format";
import { DataNotLoadedError, getGrantInputs } from "@/server/repository";

type SearchParams = PageProps<"/review">["searchParams"];

export async function ReviewPrep({ searchParams }: { searchParams: SearchParams }) {
  let input;
  try {
    input = await getGrantInputs();
  } catch (err) {
    if (err instanceof DataNotLoadedError) {
      return <p className="text-sm text-ink-2">No data loaded yet. Run <code>npm run ingest</code>, then reload.</p>;
    }
    throw err;
  }
  const options = filterOptions(input.records, input.months);
  const params = await searchParams;
  // Review prep is a programme or district view; block, grade and subject live in Program Review.
  const filter = { ...parseFilter(params, options), block: null, grade: null, subject: null };
  const s = buildSummary(input.records, input.months, filter, input);
  const latest = options.months.at(-1)!;
  const areaHref = (area: SummaryItem["area"]) =>
    area ? `/${filterToQuery({ month: filter.month, district: area.district, block: area.block, grade: null, subject: null }, latest)}` : null;
  const csvName = `pbl-follow-up-${s.scopeLabel.toLowerCase().replace(/\W+/g, "-")}-${s.month}.csv`;

  return (
    <article className="mx-auto max-w-4xl space-y-6 print:max-w-none">
      <header className="space-y-4">
        <div>
          <p className="text-xs text-muted">Monthly review brief</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {s.scopeLabel} <span className="font-normal text-ink-2">· {s.monthLabel}</span>
          </h1>
          <p className="mt-1 text-xs text-muted">
            Generated from the deterministic program review{s.prevMonth ? `, compared with ${monthLabel(s.prevMonth)}` : ""}. No AI is involved in this page.
          </p>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <ScopePicker
            months={options.months.map((m) => ({ value: m, label: monthLabel(m) }))}
            districts={options.districts}
            month={filter.month}
            district={filter.district}
          />
          <ExportBar markdown={summaryToMarkdown(s)} csv={schoolListsToCsv(s)} csvName={csvName} />
        </div>
      </header>

      <section className="rounded-xl border border-line bg-surface p-5">
        <div className="mb-2 flex items-center gap-3">
          <StatusBadge band={s.status} size="md" />
          <span className="text-xs text-muted">Overall status, set by the weakest indicator</span>
        </div>
        <p className="text-[17px] leading-relaxed font-medium">{s.headline}</p>
      </section>

      <Section title="Achievements" items={s.achievements} areaHref={areaHref} />
      {s.changes.length > 0 && <Section title={`Changes since ${monthLabel(s.prevMonth!)}`} items={s.changes} areaHref={areaHref} />}
      <Section title="Risks and gaps" items={s.risks} areaHref={areaHref} />

      {s.priorities.length > 0 && (
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-1 text-sm font-semibold">Priority areas for follow-up</h2>
          <p className="mb-3 text-xs text-muted">Ranked by students affected × gap below the 75% target, ×1.5 if falling.</p>
          <ol className="space-y-2.5">
            {s.priorities.map(({ rank, row, item }) => {
              const href = areaHref(item.area);
              return (
                <li key={row.key} className="flex gap-3 text-sm leading-relaxed">
                  <span className="tabular mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold">{rank}</span>
                  <div>
                    <span className="mr-2 inline-flex items-center gap-2">
                      {href ? (
                        <Link href={href} className="font-medium text-accent-ink hover:underline">
                          {row.label}
                        </Link>
                      ) : (
                        <span className="font-medium">{row.label}</span>
                      )}
                      <StatusBadge band={row.assessment.status} />
                    </span>
                    <span className="text-ink-2">{row.priority.reason}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {s.grants.length > 0 && <Section title="Grant reporting" items={s.grants} areaHref={areaHref} footer={<GrantLink month={s.month} />} />}

      <section className="rounded-xl border-2 border-accent/40 bg-surface p-5">
        <h2 className="mb-1 text-sm font-semibold">Discussion points for the review meeting</h2>
        <p className="mb-3 text-xs text-muted">Each prompt comes from a rule over the findings above.</p>
        <ol className="list-decimal space-y-2 pl-5 text-[15px] leading-relaxed">
          {s.discussion.map((d) => (
            <li key={d.text}>{d.text}</li>
          ))}
        </ol>
      </section>

      <SchoolLists lists={s.schoolLists} />
      <Section title="Data notes" items={s.dataNotes} areaHref={areaHref} muted />
    </article>
  );
}

function GrantLink({ month }: { month: string }) {
  return (
    <Link href={`/grants?month=${month}`} className="no-print mt-3 inline-block text-xs font-medium text-accent-ink hover:underline">
      Open grant reports →
    </Link>
  );
}

function Section({
  title,
  items,
  areaHref,
  muted,
  footer,
}: {
  title: string;
  items: SummaryItem[];
  areaHref: (a: SummaryItem["area"]) => string | null;
  muted?: boolean;
  footer?: React.ReactNode;
}) {
  if (!items.length) return null;
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      <ul className={`space-y-2 text-sm leading-relaxed ${muted ? "text-ink-2" : ""}`}>
        {items.map((i) => {
          const href = areaHref(i.area);
          return (
            <li key={i.text} className="flex gap-2.5">
              <ToneMark tone={i.tone} />
              <span>
                {i.text}
                {href && (
                  <Link href={href} className="no-print ml-1.5 text-xs font-medium text-accent-ink hover:underline">
                    Open →
                  </Link>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {footer}
    </section>
  );
}

/** Tone is shown as a shaped marker, not color alone: ▲ good, ▼ concern, • neutral. */
function ToneMark({ tone }: { tone: SummaryItem["tone"] }) {
  const map = {
    good: { glyph: "▲", cls: "text-delta-up", label: "Positive" },
    bad: { glyph: "▼", cls: "text-delta-down", label: "Concern" },
    neutral: { glyph: "•", cls: "text-muted", label: "" },
  }[tone];
  return (
    <span className={`mt-[3px] w-3 shrink-0 text-center text-[10px] ${map.cls}`} aria-label={map.label || undefined} role={map.label ? "img" : undefined}>
      {map.glyph}
    </span>
  );
}

function SchoolLists({ lists }: { lists: Record<SchoolListKey, { schoolCode: string; schoolName: string; district: string; block: string; attendanceRate: number | null; monthsRanToDate: number }[]> }) {
  const keys = (Object.keys(SCHOOL_LISTS) as SchoolListKey[]).filter((k) => lists[k].length);
  if (!keys.length) return null;
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="mb-1 text-sm font-semibold">School follow-up lists</h2>
      <p className="mb-3 text-xs text-muted">The full lists are in the CSV download, ready to share with block teams.</p>
      <div className="space-y-2">
        {keys.map((k) => (
          <details key={k} className="rounded-lg border border-line">
            <summary className="cursor-pointer px-3 py-2 text-sm">
              <span className="font-medium">{SCHOOL_LISTS[k]}</span>
              <span className="tabular ml-2 text-muted">{lists[k].length}</span>
            </summary>
            <div className="overflow-x-auto border-t border-line">
              <table className="tabular w-full min-w-[560px] text-left text-xs">
                <thead className="text-muted">
                  <tr>
                    <th className="px-3 py-1.5 font-medium">School</th>
                    <th className="px-3 py-1.5 font-medium">Block</th>
                    <th className="px-3 py-1.5 text-right font-medium">Attendance</th>
                    <th className="px-3 py-1.5 text-right font-medium">Months ran</th>
                  </tr>
                </thead>
                <tbody>
                  {lists[k].slice(0, 25).map((r) => (
                    <tr key={r.schoolCode} className="border-t border-line">
                      <td className="px-3 py-1.5">
                        {r.schoolName} <span className="text-muted">· {r.schoolCode}</span>
                      </td>
                      <td className="px-3 py-1.5">{r.block}</td>
                      <td className="px-3 py-1.5 text-right">{pct(r.attendanceRate)}</td>
                      <td className="px-3 py-1.5 text-right">{r.monthsRanToDate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lists[k].length > 25 && <p className="px-3 py-2 text-xs text-muted">Showing 25 of {lists[k].length}; download the CSV for all.</p>}
            </div>
          </details>
        ))}
      </div>
    </section>
  );
}
