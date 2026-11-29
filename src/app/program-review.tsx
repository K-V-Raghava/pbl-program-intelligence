import Link from "next/link";
import { Card } from "@/components/Card";
import { FilterBar } from "@/components/FilterBar";
import { GeoTable, type GeoTableRow } from "@/components/GeoTable";
import { direction, KpiTile } from "@/components/KpiTile";
import { StatusBadge } from "@/components/StatusBadge";
import { TrendChart } from "@/components/TrendChart";
import { bandRange } from "@/domain/risk";
import { filterOptions, filterToQuery, monthLabel, parseFilter, type ReviewFilter } from "@/domain/filters";
import { declaredScopeMismatchShare, delta } from "@/domain/metrics";
import { buildReview, type GeoRow, type Review } from "@/domain/review";
import { int, pct, pp, signedInt } from "@/lib/format";
import { DataNotLoadedError, getRecords } from "@/server/repository";

type SearchParams = PageProps<"/">["searchParams"];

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
  const href = (f: Partial<ReviewFilter>) => `/${filterToQuery({ ...filter, ...f }, latest)}`;

  return (
    <div className="space-y-6">
      <Heading review={review} href={href} />
      <FilterBar filter={filter} options={options} />
      {(filter.grade || filter.subject) && <SliceNote filter={filter} mismatchShare={declaredScopeMismatchShare(data.records, filter.month)} />}
      <WhyPanel review={review} />
      <KpiGrid review={review} />
      <TrendCard review={review} />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <FollowUp review={review} href={href} />
        <div className="space-y-6">
          <Leading review={review} href={href} />
          {review.smallSampleWatch.length > 0 && <SmallSamples review={review} href={href} />}
        </div>
      </div>
      <Card
        title={`All ${plural(review.childLevel)} in ${review.scopeLabel}`}
        subtitle="Sorted by priority. Click a column to re-sort; click a name to drill down."
      >
        <GeoTable rows={tableRows(review, href)} levelLabel={capitalise(review.childLevel)} showSchools={review.childLevel !== "school"} />
      </Card>
      <Definitions />
    </div>
  );
}

/* ---------- sections ---------- */

function Heading({ review, href }: { review: Review; href: (f: Partial<ReviewFilter>) => string }) {
  const f = review.filter;
  const crumbs = [
    { label: "All districts", to: href({ district: null, block: null }), current: !f.district },
    ...(f.district ? [{ label: f.district, to: href({ block: null }), current: !f.block }] : []),
    ...(f.block ? [{ label: f.block.replace(`${f.district} - `, ""), to: href({}), current: true }] : []),
  ];
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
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
        <h1 className="text-2xl font-semibold tracking-tight">
          {review.scopeLabel} <span className="font-normal text-ink-2">· {monthLabel(f.month)}</span>
        </h1>
      </div>
      <div className="text-right text-xs text-muted">
        {review.prevMonth ? `Compared with ${monthLabel(review.prevMonth)}` : "First reporting month: no comparison"}
      </div>
    </div>
  );
}

function SliceNote({ filter, mismatchShare }: { filter: ReviewFilter; mismatchShare: number | null }) {
  const parts = [filter.grade && `Class ${filter.grade}`, filter.subject && (filter.subject === "math" ? "Math" : "Science")].filter(Boolean);
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3 text-xs leading-relaxed text-ink-2">
      <span className="font-medium text-ink">Showing {parts.join(" · ")}.</span> Enrolment and attendance use only those sessions.
      {filter.grade && ` Schools with no Class ${filter.grade} students are left out.`} Participation and evidence are answered once per
      school, so they stay school-level. Slices use the attendance figures, not the &ldquo;which class / which subject&rdquo; answers
      {mismatchShare !== null &&
        `: across the programme this month, ${pct(mismatchShare, 0)} of schools that ran PBL reported attendance in classes or subjects they did not list`}
      .
    </div>
  );
}

function WhyPanel({ review }: { review: Review }) {
  const a = review.assessment;
  return (
    <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby="why-heading">
      <div className="flex flex-wrap items-center gap-3">
        <h2 id="why-heading" className="text-sm font-semibold">
          Overall status
        </h2>
        <StatusBadge band={a.status} size="md" />
        <span className="text-xs text-muted">The status of the weakest indicator</span>
      </div>
      <p className="mt-3 text-[15px] leading-relaxed">{a.reasons[0]}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="tabular w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="py-1.5 pr-3 font-medium">Indicator</th>
              <th className="py-1.5 pr-3 text-right font-medium">Value</th>
              <th className="py-1.5 pr-3 font-medium">Band</th>
              <th className="py-1.5 pr-3 font-medium">To next band</th>
              <th className="py-1.5 text-right font-medium">vs last month</th>
            </tr>
          </thead>
          <tbody>
            {a.indicators.map((i) => (
              <tr key={i.key} className={`border-b border-line last:border-0 ${i.key === a.weakest && a.status !== "On Track" ? "bg-surface-2" : ""}`}>
                <td className="py-2 pr-3">{i.label}</td>
                <td className="py-2 pr-3 text-right font-medium">{pct(i.value)}</td>
                <td className="py-2 pr-3">
                  <StatusBadge band={i.band} /> <span className="ml-1 text-xs text-muted">{bandRange(i.band)}</span>
                </td>
                <td className="py-2 pr-3 text-xs text-ink-2">{i.next ? `${(i.next.gap * 100).toFixed(1)}pp to ${i.next.band}` : "At target"}</td>
                <td className={`py-2 text-right ${i.change !== null && i.change <= -0.0005 ? "text-delta-down" : i.change === null ? "text-muted" : "text-ink-2"}`}>
                  {pp(i.change)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {a.smallSample && <p className="mt-3 text-xs text-ink-2">{a.reasons.at(-1)}</p>}
    </section>
  );
}

function KpiGrid({ review }: { review: Review }) {
  const k = review.kpis;
  const p = review.prev;
  const ind = Object.fromEntries(review.assessment.indicators.map((i) => [i.key, i]));
  const vs = review.prevMonth ? `vs ${monthLabel(review.prevMonth, "short")}` : undefined;
  return (
    <section aria-label="Key metrics" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <KpiTile
        label="Schools reporting"
        value={int(k.totalSchools)}
        delta={p ? signedInt(k.totalSchools - p.totalSchools) : null}
        deltaDirection={p ? "flat" : null}
        deltaLabel={vs}
        detail="Survey responses in this selection."
      />
      <KpiTile
        label="Schools running PBL"
        value={pct(k.participationRate)}
        band={ind.participation.band}
        delta={pp(ind.participation.change)}
        deltaDirection={direction(ind.participation.change)}
        deltaLabel={vs}
        detail={
          <>
            {int(k.participatingSchools)} of {int(k.totalSchools)} schools
            {p && ` (${signedInt(k.participatingSchools - p.participatingSchools)})`}
          </>
        }
      />
      <KpiTile
        label="Evidence submitted"
        value={pct(k.evidenceRate)}
        band={ind.evidence.band}
        delta={pp(ind.evidence.change)}
        deltaDirection={direction(ind.evidence.change)}
        deltaLabel={vs}
        detail={
          <>
            {int(k.evidenceSchools)} schools · {pct(k.evidenceRateOfParticipating)} of schools that ran PBL
          </>
        }
      />
      <KpiTile
        label="Enrolment, Classes 6–8"
        value={int(k.totalEnrolment)}
        detail={
          <>
            {int(k.studentsReached)} students in schools that ran PBL
            {p && ` (${signedInt(k.studentsReached - p.studentsReached)} ${vs})`}
          </>
        }
      />
      <KpiTile
        label="Attendance"
        value={pct(k.attendanceRate)}
        band={ind.attendance.band}
        delta={pp(ind.attendance.change)}
        deltaDirection={direction(ind.attendance.change)}
        deltaLabel={vs}
        detail={
          <>
            {int(k.attendedSessions)} of {int(k.possibleSessions)} possible student-sessions
          </>
        }
      />
      <KpiTile
        label="Attendance where PBL ran"
        value={pct(k.attendanceRateParticipating)}
        delta={p ? pp(delta(k.attendanceRateParticipating, p.attendanceRateParticipating)) : null}
        deltaDirection={p ? direction(delta(k.attendanceRateParticipating, p.attendanceRateParticipating)) : null}
        deltaLabel={vs}
        detail="Session quality: leaves out schools that did not run PBL."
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
    <Card title="Three-month trend" subtitle={`${review.scopeLabel}, same selection each month`}>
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
        <div className="mt-4 rounded-lg bg-surface-2 px-4 py-3 text-sm leading-relaxed">
          <span className="font-medium">Where the attendance change came from.</span>{" "}
          <span className="text-ink-2">
            Attendance moved {pp(d.total)} since {monthLabel(review.prevMonth, "short")}: {pp(d.reach)} because{" "}
            {d.reach >= 0 ? "more" : "fewer"} schools ran PBL, and {pp(d.session)} from {d.session >= 0 ? "better" : "lower"} attendance in
            schools that ran it.
            {Math.abs(d.reach) > Math.abs(d.session) * 2 && " Most of the movement is reach, not session quality."}
          </span>
        </div>
      )}
    </Card>
  );
}

function FollowUp({ review, href }: { review: Review; href: (f: Partial<ReviewFilter>) => string }) {
  return (
    <Card
      title="Follow up first"
      subtitle={`${capitalise(plural(review.childLevel))} ranked by students affected × gap below the 75% target, ×1.5 if falling.${
        review.childLevel !== "school" ? " Areas under 5 schools are listed separately." : ""
      }`}
    >
      {review.followUp.length === 0 ? (
        <p className="text-sm text-ink-2">Every {review.childLevel} here is at or above target on all three indicators.</p>
      ) : (
        <ol className="space-y-3">
          {review.followUp.map((row, i) => (
            <li key={row.key} className="flex gap-3 rounded-lg border border-line p-3">
              <span className="tabular mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-semibold">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <AreaLink row={row} href={href} />
                  <StatusBadge band={row.assessment.status} />
                  {row.level !== "school" && (
                    <span className="text-xs text-muted">
                      {int(row.kpis.totalSchools)} school{row.kpis.totalSchools === 1 ? "" : "s"}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm leading-snug text-ink-2">{row.priority.reason}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function Leading({ review, href }: { review: Review; href: (f: Partial<ReviewFilter>) => string }) {
  return (
    <Card title="Leading" subtitle="Behind or better, ranked by their weakest indicator">
      {review.leading.length === 0 && (
        <p className="text-sm text-ink-2">No {review.childLevel} outside the follow-up list is Behind or better yet.</p>
      )}
      <ul className="divide-y divide-line">
        {review.leading.map((row) => {
          const weakest = [...row.assessment.indicators].sort((a, b) => (a.value ?? 0) - (b.value ?? 0))[0];
          return (
            <li key={row.key} className="flex items-center justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <AreaLink row={row} href={href} />
                <div className="text-xs text-muted">
                  Lowest: {weakest.label.toLowerCase()} {pct(weakest.value)}
                </div>
              </div>
              <StatusBadge band={row.assessment.status} />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function SmallSamples({ review, href }: { review: Review; href: (f: Partial<ReviewFilter>) => string }) {
  return (
    <Card title="Small samples to check" subtitle="Under 5 schools, so one school swings the rates. Verify before acting.">
      <ul className="divide-y divide-line">
        {review.smallSampleWatch.slice(0, 8).map((row) => (
          <li key={row.key} className="flex items-center justify-between gap-3 py-2 text-sm">
            <div className="min-w-0">
              <AreaLink row={row} href={href} />
              <div className="text-xs text-muted">
                {row.kpis.totalSchools} school{row.kpis.totalSchools === 1 ? "" : "s"} · {row.assessment.reasons[0].replace(/\.$/, "")}
              </div>
            </div>
            <StatusBadge band={row.assessment.status} />
          </li>
        ))}
      </ul>
      {review.smallSampleWatch.length > 8 && <p className="mt-2 text-xs text-muted">+{review.smallSampleWatch.length - 8} more in the table below.</p>}
    </Card>
  );
}

function Definitions() {
  return (
    <details className="rounded-xl border border-line bg-surface p-5 text-sm">
      <summary className="cursor-pointer font-semibold">How these numbers are calculated</summary>
      <dl className="mt-3 grid gap-x-8 gap-y-3 text-ink-2 sm:grid-cols-2">
        <Def term="Participation">Schools that ran PBL this month ÷ schools reporting.</Def>
        <Def term="Evidence submitted">Schools that submitted evidence ÷ schools reporting (matches the grant reports). Also shown as a share of schools that ran PBL.</Def>
        <Def term="Attendance">
          Student-sessions attended ÷ possible student-sessions, where possible = enrolment × subjects (Science and Math). Schools that did not run PBL count as zero attendance.
        </Def>
        <Def term="Attendance where PBL ran">The same ratio, only for schools that ran PBL. Attendance = (share of possible sessions in those schools) × this rate.</Def>
        <Def term="Status">
          Each indicator gets a band: On Track ≥75%, Behind 60–75%, At Risk 35–60%, Critical &lt;35%. An area takes the band of its weakest indicator.
        </Def>
        <Def term="Pooled, not averaged">
          Counts are added up before dividing. Averaging school rates would let small schools outweigh large ones: in the September 2025 data,
          District AA averages 62.9% (Behind) but pools to 30.1% (Critical).
        </Def>
      </dl>
    </details>
  );
}

function NotLoaded() {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-line bg-surface p-6 text-sm">
      <h1 className="text-lg font-semibold">No data loaded yet</h1>
      <p className="mt-2 text-ink-2">Run the ingestion step to validate the CSVs and build the database, then reload this page.</p>
      <pre className="mt-3 rounded-lg bg-surface-2 p-3 text-xs">npm run ingest</pre>
    </div>
  );
}

/* ---------- helpers ---------- */

function Def({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="font-medium text-ink">{term}</dt>
      <dd className="mt-0.5 text-xs leading-relaxed">{children}</dd>
    </div>
  );
}

function AreaLink({ row, href }: { row: GeoRow; href: (f: Partial<ReviewFilter>) => string }) {
  const to = linkFor(row, href);
  return to ? (
    <Link href={to} scroll={false} className="font-medium text-accent-ink hover:underline">
      {row.label}
    </Link>
  ) : (
    <span className="font-medium">{row.label}</span>
  );
}

function linkFor(row: GeoRow, href: (f: Partial<ReviewFilter>) => string): string | null {
  if (row.level === "district") return href({ district: row.key, block: null });
  if (row.level === "block") return href({ block: row.key });
  return null;
}

function tableRows(review: Review, href: (f: Partial<ReviewFilter>) => string): GeoTableRow[] {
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
    note:
      review.childLevel === "school"
        ? schoolNote(row)
        : row.assessment.status === "On Track"
          ? "All indicators at or above 75%."
          : row.assessment.reasons[0].replace(/ \(.*?\)/, "").replace(/, [\d.]+pp below the .* threshold/, ""),
  }));
}

function schoolNote(row: GeoRow) {
  const k = row.kpis;
  if (k.participatingSchools === 0) return "Did not run PBL this month.";
  return k.evidenceSchools ? "Ran PBL · evidence submitted" : "Ran PBL · no evidence submitted";
}

function plural(level: string) {
  return level === "school" ? "schools" : `${level}s`;
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
