import Link from "next/link";
import { ExportBar } from "@/components/ExportBar";
import { ScopePicker } from "@/components/ScopePicker";
import { StatusBadge } from "@/components/StatusBadge";
import { TARGET_RATE } from "@/config/thresholds";
import { filterOptions, filterToQuery, monthLabel, parseFilter } from "@/domain/filters";
import { buildSummary, schoolListsToCsv, summaryToMarkdown, type SchoolListRow, type SummaryItem } from "@/domain/summary";
import { pct, pp } from "@/lib/format";
import { DataNotLoadedError, getGrantInputs } from "@/server/repository";

type SearchParams = PageProps<"/review">["searchParams"];
type AreaHref = (a: SummaryItem["area"]) => string | null;

const LIST_PREVIEW = 25;

export async function ReviewPrep({ searchParams }: { searchParams: SearchParams }) {
  let input;
  try {
    input = await getGrantInputs();
  } catch (err) {
    if (err instanceof DataNotLoadedError) {
      return (
        <p className="text-sm text-ink-2">
          No data loaded. Run <code>npm run ingest</code>, then reload.
        </p>
      );
    }
    throw err;
  }
  const options = filterOptions(input.records, input.months);
  const params = await searchParams;
  // Review prep is a programme or district view; block, grade and subject live in Program Review.
  const filter = { ...parseFilter(params, options), block: null, grade: null, subject: null };
  const s = buildSummary(input.records, input.months, filter, input);
  const latest = options.months.at(-1)!;
  const areaHref: AreaHref = (area) =>
    area ? `/${filterToQuery({ month: filter.month, district: area.district, block: area.block, grade: null, subject: null }, latest)}` : null;
  const csvName = `pbl-follow-up-${s.scopeLabel.toLowerCase().replace(/\W+/g, "-")}-${s.month}.csv`;
  const a = s.review.assessment;
  const vs = s.prevMonth ? `vs ${monthLabel(s.prevMonth, "short").split(" ")[0]}` : null;

  return (
    <article className="mx-auto max-w-4xl space-y-5 print:max-w-none">
      <header className="space-y-4">
        <div>
          <p className="text-xs text-muted">Review brief</p>
          <h1 className="text-2xl font-semibold tracking-tight">
            {s.scopeLabel} <span className="font-normal text-ink-2">· {s.monthLabel}</span>
          </h1>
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

      <section aria-label="Status" className="rounded-xl border border-line bg-surface p-5">
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-2">
          <StatusBadge band={s.status} size="md" />
          <span>{a.reasons[0]}</span>
        </p>
        <dl className="tabular mt-4 grid grid-cols-3 gap-4">
          {a.indicators.map((i) => (
            <div key={i.key}>
              <dt className="text-xs text-muted">{i.label}</dt>
              <dd className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                <span className="text-xl font-semibold">{pct(i.value)}</span>
                {i.change !== null && (
                  <span className="text-xs">
                    <span className={i.change >= 0.0005 ? "text-delta-up" : i.change <= -0.0005 ? "text-delta-down" : "text-muted"}>{pp(i.change)}</span>
                    {vs && <span className="text-muted"> {vs}</span>}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <Section title="Progress" items={[...s.achievements, ...s.changes]} areaHref={areaHref} />
      <Section title="Risks" items={s.risks} areaHref={areaHref} lists={s.schoolLists} />

      {s.priorities.length > 0 && (
        <section className="rounded-xl border border-line bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold" title={`Ranked by students × gap below the ${Math.round(TARGET_RATE * 100)}% target, ×1.5 if falling`}>
            Priority follow-up
          </h2>
          <ol className="space-y-2">
            {s.priorities.map(({ rank, row, item }) => {
              const href = areaHref(item.area);
              return (
                <li key={row.key} className="flex gap-3 text-sm">
                  <span className="tabular mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold">{rank}</span>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    {href ? (
                      <Link href={href} className="font-medium text-accent-ink hover:underline">
                        {row.label}
                      </Link>
                    ) : (
                      <span className="font-medium">{row.label}</span>
                    )}
                    <StatusBadge band={row.assessment.status} />
                    <span className="text-xs text-muted">{row.priority.reason}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {s.discussion.length > 0 && (
        <section className="rounded-xl border border-accent/40 bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold">Discussion points</h2>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
            {s.discussion.map((d) => (
              <li key={d.text}>{d.text}</li>
            ))}
          </ol>
        </section>
      )}

      <Section
        title="Grants"
        items={s.grants}
        areaHref={areaHref}
        footer={
          <Link href={`/grants?month=${s.month}`} className="no-print mt-3 inline-block text-xs font-medium text-accent-ink hover:underline">
            Open grant reports →
          </Link>
        }
      />

      {s.dataNotes.length > 0 && <p className="text-xs text-muted">{s.dataNotes.map((n) => n.text).join(" ")}</p>}
    </article>
  );
}

function Section({
  title,
  items,
  areaHref,
  lists,
  footer,
}: {
  title: string;
  items: SummaryItem[];
  areaHref: AreaHref;
  lists?: Record<string, SchoolListRow[]>;
  footer?: React.ReactNode;
}) {
  if (!items.length) return null;
  return (
    <section className="rounded-xl border border-line bg-surface p-5">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      <ul className="space-y-1.5 text-sm leading-relaxed">
        {items.map((i) => {
          const href = areaHref(i.area);
          const rows = i.list && lists?.[i.list];
          if (rows?.length) {
            return (
              <li key={i.text}>
                <details className="group">
                  <summary className="flex cursor-pointer list-none gap-2.5 [&::-webkit-details-marker]:hidden">
                    <ToneMark tone={i.tone} />
                    <span>
                      {i.text}
                      <span aria-hidden className="no-print ml-1.5 inline-block text-muted transition-transform group-open:rotate-90">
                        ›
                      </span>
                    </span>
                  </summary>
                  <SchoolTable rows={rows} />
                </details>
              </li>
            );
          }
          return (
            <li key={i.text} className="flex gap-2.5">
              <ToneMark tone={i.tone} />
              <span>
                {i.text}
                {href && (
                  <Link href={href} className="no-print ml-1.5 text-xs font-medium text-accent-ink hover:underline">
                    Open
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

function SchoolTable({ rows }: { rows: SchoolListRow[] }) {
  return (
    <div className="mt-2 mb-1 ml-5 overflow-x-auto rounded-lg border border-line">
      <table className="tabular w-full min-w-[480px] text-left text-xs">
        <thead className="text-muted">
          <tr>
            <th className="px-3 py-1.5 font-medium">School</th>
            <th className="px-3 py-1.5 font-medium">Block</th>
            <th className="px-3 py-1.5 text-right font-medium">Attendance</th>
            <th className="px-3 py-1.5 text-right font-medium">Months ran</th>
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, LIST_PREVIEW).map((r) => (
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
      {rows.length > LIST_PREVIEW && (
        <p className="border-t border-line px-3 py-1.5 text-xs text-muted">
          {LIST_PREVIEW} of {rows.length}; full list in the CSV
        </p>
      )}
    </div>
  );
}
