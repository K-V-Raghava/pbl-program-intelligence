import Link from "next/link";
import { Card } from "@/components/Card";
import { FilterBar } from "@/components/FilterBar";
import { GeoTable, type GeoTableRow } from "@/components/GeoTable";
import { direction, KpiTile } from "@/components/KpiTile";
import { StatusBadge } from "@/components/StatusBadge";
import { TrendChart } from "@/components/TrendChart";
import { MIN_SAMPLE_SCHOOLS, TARGET_RATE } from "@/config/thresholds";
import { filterOptions, filterToQuery, monthLabel, parseFilter, type ReviewFilter } from "@/domain/filters";
import { delta } from "@/domain/metrics";
import { buildReview, type GeoRow, type Review } from "@/domain/review";
import { int, pct, pp, signedInt } from "@/lib/format";
import { DataNotLoadedError, getRecords } from "@/server/repository";

type SearchParams = PageProps<"/">["searchParams"];
type Href = (f: Partial<ReviewFilter>) => string;

export async function ProgramReview({ searchParams }: { searchParams: SearchParams }) {
  let data;
  try {
    data = await getRecords();
  } catch (err) {
    if (err instanceof DataNotLoadedError) return <NotLoaded />;
    throw err;
  }
  const options = filterOptions(data.records, data.months);
  const filter = parseFilter(await searchParams, options);
  const review = buildReview(data.records, data.months, filter);
  const latest = options.months.at(-1)!;
  const href: Href = (f) => `/${filterToQuery({ ...filter, ...f }, latest)}`;

  return (
    <div className="space-y-6">
      <Heading review={review} href={href} />
      <FilterBar filter={filter} options={options} />
      {(filter.grade || filter.subject) && <SliceNote filter={filter} />}
      <KpiGrid review={review} />
      <TrendCard review={review} />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <FollowUp review={review} href={href} />
        <div className="space-y-6">
          <Leading review={review} href={href} />
          {review.smallSampleWatch.length > 0 && <SmallSamples review={review} href={href} />}
        </div>
      </div>
      <Card title={review.level === "programme" ? "All districts" : `${capitalise(plural(review.childLevel))} in ${review.scopeLabel}`}>
        <GeoTable rows={tableRows(review, href)} levelLabel={capitalise(review.childLevel)} showSchools={review.childLevel !== "school"} />
      </Card>
    </div>
  );
}

/* ---------- sections ---------- */

function Heading({ review, href }: { review: Review; href: Href }) {
  const f = review.filter;
  const a = review.assessment;
  const crumbs = [
    { label: "All districts", to: href({ district: null, block: null }), current: !f.district },
    ...(f.district ? [{ label: f.district, to: href({ block: null }), current: !f.block }] : []),
    ...(f.block ? [{ label: f.block.replace(`${f.district} - `, ""), to: href({}), current: true }] : []),
  ];
  return (
    <div>
      {crumbs.length > 1 && (
        <nav aria-label="Scope" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-muted">
          {crumbs.map((c, i) => (
            <span key={c.label} className="flex items-center gap-1">
              {i > 0 && <span aria-hidden>›</span>}
              {c.current ? (
                <span className="text-ink-2">{c.label}</span>
              ) : (
                <Link href={c.to} scroll={false} className="hover:text-ink hover:underline">
                  {c.label}
                </Link>
              )}
            </span>
          ))}
        </nav>
      )}
      <h1 className="text-2xl font-semibold tracking-tight">
        {review.scopeLabel} <span className="font-normal text-ink-2">· {monthLabel(f.month)}</span>
      </h1>
      <p className="mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-ink-2">
        <StatusBadge band={a.status} size="md" />
        <span>{a.reasons[0]}</span>
        {a.smallSample && a.status !== "No data" && <span className="text-xs text-muted">{a.reasons.at(-1)}</span>}
      </p>
    </div>
  );
}

function SliceNote({ filter }: { filter: ReviewFilter }) {
  const parts = [filter.grade && `Class ${filter.grade}`, filter.subject && (filter.subject === "math" ? "Math" : "Science")].filter(Boolean);
  return (
    <p className="text-xs text-muted">
      <span className="font-medium text-ink-2">{parts.join(" · ")}</span> applies to enrolment and attendance. Participation and evidence are
      school-level.
    </p>
  );
}

function KpiGrid({ review }: { review: Review }) {
  const k = review.kpis;
  const p = review.prev;
  const ind = Object.fromEntries(review.assessment.indicators.map((i) => [i.key, i]));
  const vs = review.prevMonth ? `vs ${monthLabel(review.prevMonth, "short").split(" ")[0]}` : undefined;
  const change = (now: number, before: number | undefined) => (p && before !== undefined ? ` (${signedInt(now - before)})` : "");
  return (
    <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <KpiTile
        label="Schools reporting"
        value={int(k.totalSchools)}
        delta={p ? signedInt(k.totalSchools - p.totalSchools) : null}
        deltaDirection={p ? "flat" : null}
        deltaLabel={vs}
      />
      <KpiTile
        label="Schools running PBL"
        value={pct(k.participationRate)}
        band={ind.participation.band}
        delta={pp(ind.participation.change)}
        deltaDirection={direction(ind.participation.change)}
        deltaLabel={vs}
        detail={`${int(k.participatingSchools)} schools${change(k.participatingSchools, p?.participatingSchools)}`}
      />
      <KpiTile
        label="Evidence submitted"
        value={pct(k.evidenceRate)}
        band={ind.evidence.band}
        delta={pp(ind.evidence.change)}
        deltaDirection={direction(ind.evidence.change)}
        deltaLabel={vs}
        detail={`${int(k.evidenceSchools)} schools${change(k.evidenceSchools, p?.evidenceSchools)}`}
      />
      <KpiTile
        label="Enrolment, Classes 6–8"
        value={int(k.totalEnrolment)}
        delta={p ? signedInt(k.totalEnrolment - p.totalEnrolment) : null}
        deltaDirection={p ? "flat" : null}
        deltaLabel={vs}
        detail={`${int(k.studentsReached)} in schools running PBL${change(k.studentsReached, p?.studentsReached)}`}
      />
      <KpiTile
        label="Attendance"
        value={pct(k.attendanceRate)}
        band={ind.attendance.band}
        delta={pp(ind.attendance.change)}
        deltaDirection={direction(ind.attendance.change)}
        deltaLabel={vs}
        detail={`${int(k.attendedSessions)} of ${int(k.possibleSessions)} student-sessions`}
      />
      <KpiTile
        label="Attendance where PBL ran"
        value={pct(k.attendanceRateParticipating)}
        delta={p ? pp(delta(k.attendanceRateParticipating, p.attendanceRateParticipating)) : null}
        deltaDirection={p ? direction(delta(k.attendanceRateParticipating, p.attendanceRateParticipating)) : null}
        deltaLabel={vs}
      />
    </section>
  );
}

function TrendCard({ review }: { review: Review }) {
  const raw = review.decomposition;
  // Round the parts so they add up to the rounded total on screen.
  const round = (x: number) => Math.round(x * 1000) / 1000;
  const d = raw && { total: round(raw.total), reach: round(raw.reach), session: round(raw.total) - round(raw.reach) };
  return (
    <Card title="Trend">
      <TrendChart
        points={review.trend.map((t) => ({
          month: t.month,
          label: monthLabel(t.month, "short"),
          participation: t.kpis.participationRate,
          evidence: t.kpis.evidenceRate,
          attendance: t.kpis.attendanceRate,
        }))}
      />
      {d && review.prevMonth && Math.abs(d.total) >= 0.0005 && (
        <dl className="tabular mt-4 flex flex-wrap gap-x-6 gap-y-1 border-t border-line pt-3 text-xs">
          <Stat term={`Attendance vs ${monthLabel(review.prevMonth, "short")}`} value={pp(d.total)} />
          <Stat term="from schools running PBL" value={pp(d.reach)} />
          <Stat term="from attendance where PBL ran" value={pp(d.session)} />
        </dl>
      )}
    </Card>
  );
}

function FollowUp({ review, href }: { review: Review; href: Href }) {
  return (
    <Card
      title="Follow up first"
      hint={`Ranked by students × gap below the ${Math.round(TARGET_RATE * 100)}% target, ×1.5 if falling.${review.childLevel !== "school" ? ` Areas under ${MIN_SAMPLE_SCHOOLS} schools are listed separately.` : ""}`}
    >
      {review.followUp.length === 0 ? (
        <p className="text-sm text-ink-2">All {plural(review.childLevel)} at or above target.</p>
      ) : (
        <ol className="divide-y divide-line">
          {review.followUp.map((row, i) => (
            <li key={row.key} className="flex gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="tabular mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <AreaLink row={row} href={href} />
                  <StatusBadge band={row.assessment.status} />
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  {row.level !== "school" && `${schools(row.kpis.totalSchools)} · `}
                  {row.priority.reason}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Leading({ review, href }: { review: Review; href: Href }) {
  return (
    <Card title="Top performers" hint="Behind or better, ranked by their lowest indicator">
      {review.leading.length === 0 ? (
        <p className="text-sm text-ink-2">None this month.</p>
      ) : (
        <ul className="divide-y divide-line">
          {review.leading.map((row) => {
            const low = [...row.assessment.indicators].sort((a, b) => (a.value ?? 0) - (b.value ?? 0))[0];
            return (
              <li key={row.key} className="flex items-center gap-3 py-2 text-sm first:pt-0 last:pb-0">
                <AreaLink row={row} href={href} />
                <span className="flex-1 text-xs text-muted">
                  lowest {lower(low.label)} {pct(low.value)}
                </span>
                <StatusBadge band={row.assessment.status} />
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function SmallSamples({ review, href }: { review: Review; href: Href }) {
  return (
    <Card title={`Under ${MIN_SAMPLE_SCHOOLS} schools`} hint="One school swings these rates. Not ranked; verify before acting.">
      <ul className="divide-y divide-line">
        {review.smallSampleWatch.slice(0, 8).map((row) => {
          const w = row.assessment.indicators.find((i) => i.key === row.assessment.weakest);
          return (
            <li key={row.key} className="flex items-center gap-3 py-2 text-sm first:pt-0 last:pb-0">
              <AreaLink row={row} href={href} />
              <span className="flex-1 text-xs text-muted">
                {schools(row.kpis.totalSchools)}
                {w && ` · ${lower(w.label)} ${pct(w.value)}`}
              </span>
              <StatusBadge band={row.assessment.status} />
            </li>
          );
        })}
      </ul>
      {review.smallSampleWatch.length > 8 && <p className="mt-2 text-xs text-muted">+{review.smallSampleWatch.length - 8} more in the table</p>}
    </Card>
  );
}

function NotLoaded() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-line bg-surface p-6 text-sm">
      <h1 className="text-lg font-semibold">No data loaded</h1>
      <p className="mt-2 text-ink-2">
        Run <code>npm run ingest</code>, then reload.
      </p>
    </div>
  );
}

/* ---------- helpers ---------- */

function Stat({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <dt className="text-muted">{term}</dt>
      <dd className="font-medium text-ink">{value}</dd>
    </div>
  );
}

function AreaLink({ row, href }: { row: GeoRow; href: Href }) {
  const to = linkFor(row, href);
  return to ? (
    <Link href={to} scroll={false} className="font-medium text-accent-ink hover:underline">
      {row.label}
    </Link>
  ) : (
    <span className="font-medium">{row.label}</span>
  );
}

function linkFor(row: GeoRow, href: Href): string | null {
  if (row.level === "district") return href({ district: row.key, block: null });
  if (row.level === "block") return href({ block: row.key });
  return null;
}

function tableRows(review: Review, href: Href): GeoTableRow[] {
  return review.children.map((row) => ({
    key: row.key,
    label: row.label,
    href: linkFor(row, href),
    schools: row.kpis.totalSchools,
    participation: row.kpis.participationRate,
    evidence: row.kpis.evidenceRate,
    attendance: row.kpis.attendanceRate,
    attendanceChange: row.prev ? delta(row.kpis.attendanceRate, row.prev.attendanceRate) : null,
    status: row.assessment.status,
    smallSample: review.childLevel !== "school" && row.priority.smallSample,
    score: row.priority.score,
  }));
}

function schools(n: number) {
  return `${int(n)} school${n === 1 ? "" : "s"}`;
}

function plural(level: string) {
  return level === "school" ? "schools" : `${level}s`;
}

/** Lower-case the first letter unless it starts an acronym ("PBL participation" stays as is). */
function lower(s: string) {
  return s.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
