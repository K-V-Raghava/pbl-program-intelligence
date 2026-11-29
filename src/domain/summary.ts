import { LOW_ATTENDANCE_CHECK, MIN_SAMPLE_SCHOOLS } from "@/config/thresholds";
import { assessArea, INDICATORS, type IndicatorKey } from "./assess";
import { buildFactSheet, reportableMonths, type GrantInputs } from "./factsheet";
import { monthLabel, type ReviewFilter } from "./filters";
import { declaredScopeMismatchShare, kpis, recordSums, ZERO_SUMS } from "./metrics";
import { buildReview, type GeoRow, type Review } from "./review";
import { BAND_SEVERITY } from "./risk";
import { BANDS, type Band, type Month, type SchoolMonthRecord } from "./types";

/** A line in the summary. `area` lets the UI link to that area in Program Review. */
export interface SummaryItem {
  text: string;
  tone: "good" | "bad" | "neutral";
  area?: { district: string | null; block: string | null };
}

export interface SchoolListRow {
  list: SchoolListKey;
  district: string;
  block: string;
  schoolCode: string;
  schoolName: string;
  ranPbl: boolean;
  evidence: boolean;
  attendanceRate: number | null;
  monthsRanToDate: number;
}

export const SCHOOL_LISTS = {
  stopped: "Ran PBL last month, not this month",
  noEvidence: "Ran PBL this month, no evidence submitted",
  neverRan: "Has not run PBL in any month to date",
  lowAttendance: `Ran PBL, attendance under ${Math.round(LOW_ATTENDANCE_CHECK * 100)}% (check the entry)`,
} as const;
export type SchoolListKey = keyof typeof SCHOOL_LISTS;

export interface ReviewSummary {
  scopeLabel: string;
  month: Month;
  monthLabel: string;
  prevMonth: Month | null;
  headline: string;
  status: Band;
  achievements: SummaryItem[];
  changes: SummaryItem[];
  risks: SummaryItem[];
  priorities: { rank: number; row: GeoRow; item: SummaryItem }[];
  discussion: SummaryItem[];
  grants: SummaryItem[];
  dataNotes: SummaryItem[];
  schoolLists: Record<SchoolListKey, SchoolListRow[]>;
  review: Review;
}

const pct = (x: number | null) => (x === null ? "—" : `${(x * 100).toFixed(1)}%`);
const pp = (x: number) => `${x >= 0 ? "+" : "−"}${Math.abs(x * 100).toFixed(1)}pp`;
const n = (x: number) => x.toLocaleString("en-IN");
const NAME: Record<IndicatorKey, string> = { participation: "PBL participation", evidence: "Evidence submission", attendance: "Attendance" };
const LOWER: Record<IndicatorKey, string> = { participation: "PBL participation", evidence: "evidence submission", attendance: "attendance" };
const ppAbs = (x: number) => `${Math.abs(x * 100).toFixed(1)}pp`;
const plural = (count: number, one: string, many = `${one}s`) => `${n(count)} ${count === 1 ? one : many}`;

function areaOf(row: GeoRow): SummaryItem["area"] {
  if (row.level === "district") return { district: row.key, block: null };
  if (row.level === "block") return { district: row.key.split(" - ")[0], block: row.key };
  return undefined;
}

function schoolLists(records: readonly SchoolMonthRecord[], months: readonly Month[], f: ReviewFilter, prevMonth: Month | null) {
  const inScope = (r: SchoolMonthRecord) => (!f.district || r.district === f.district) && (!f.block || r.block === f.block);
  const upTo = new Set(months.filter((m) => m <= f.month));
  const ranCount = new Map<string, number>();
  for (const r of records) if (upTo.has(r.month) && r.conducted && inScope(r)) ranCount.set(r.schoolCode, (ranCount.get(r.schoolCode) ?? 0) + 1);
  const prev = new Map(records.filter((r) => r.month === prevMonth && inScope(r)).map((r) => [r.schoolCode, r]));

  const lists: Record<SchoolListKey, SchoolListRow[]> = { stopped: [], noEvidence: [], neverRan: [], lowAttendance: [] };
  for (const r of records) {
    if (r.month !== f.month || !inScope(r)) continue;
    const rate = kpis(recordSums(r) ?? ZERO_SUMS).attendanceRate;
    const row = (list: SchoolListKey): SchoolListRow => ({
      list,
      district: r.district,
      block: r.block,
      schoolCode: r.schoolCode,
      schoolName: r.schoolName,
      ranPbl: r.conducted,
      evidence: r.evidenceSubmitted,
      attendanceRate: rate,
      monthsRanToDate: ranCount.get(r.schoolCode) ?? 0,
    });
    if (!r.conducted && prev.get(r.schoolCode)?.conducted) lists.stopped.push(row("stopped"));
    if (r.conducted && !r.evidenceSubmitted) lists.noEvidence.push(row("noEvidence"));
    if (!ranCount.has(r.schoolCode)) lists.neverRan.push(row("neverRan"));
    if (r.conducted && rate !== null && rate < LOW_ATTENDANCE_CHECK) lists.lowAttendance.push(row("lowAttendance"));
  }
  const order = (a: SchoolListRow, b: SchoolListRow) => a.district.length - b.district.length || a.district.localeCompare(b.district) || a.block.localeCompare(b.block) || a.schoolCode.localeCompare(b.schoolCode);
  for (const k of Object.keys(lists) as SchoolListKey[]) lists[k].sort(order);
  return lists;
}

/**
 * Structured monthly review summary for a scope (programme, district or block) and month.
 * Every statement is derived from the deterministic review; nothing here needs AI.
 */
export function buildSummary(
  records: readonly SchoolMonthRecord[],
  months: readonly Month[],
  filter: ReviewFilter,
  grantInput?: GrantInputs | null,
): ReviewSummary {
  const f: ReviewFilter = { ...filter, grade: null, subject: null };
  const review = buildReview(records, months, f);
  const k = review.kpis;
  const p = review.prev;
  const a = review.assessment;
  const prevLabel = review.prevMonth ? monthLabel(review.prevMonth) : null;
  const ind = Object.fromEntries(a.indicators.map((i) => [i.key, i])) as Record<IndicatorKey, (typeof a.indicators)[number]>;
  const childWord = review.childLevel === "school" ? "school" : review.childLevel;
  const lists = schoolLists(records, months, f, review.prevMonth);

  // Headline
  const weakest = a.weakest ? ind[a.weakest] : null;
  const headline =
    `${review.scopeLabel}, ${monthLabel(f.month)}: ${a.status}. ` +
    INDICATORS.map((i) => `${NAME[i.key].replace("PBL participation", "Participation")} ${pct(ind[i.key].value)}${ind[i.key].change !== null ? ` (${pp(ind[i.key].change!)})` : ""}`).join(", ") +
    "." +
    (weakest && weakest.band !== "On Track" ? ` ${NAME[weakest.key]} is the constraint.` : "");

  // Band movement among child areas
  const moved = review.children
    .filter((r) => r.prev && r.prev.totalSchools > 0)
    .map((r) => ({ row: r, before: assessArea(r.prev!).status, after: r.assessment.status }));
  const up = moved.filter((m) => BAND_SEVERITY[m.after] < BAND_SEVERITY[m.before]);
  const down = moved.filter((m) => BAND_SEVERITY[m.after] > BAND_SEVERITY[m.before]);

  // Achievements
  const achievements: SummaryItem[] = [];
  if (!p) {
    achievements.push({ text: `First reporting month: there is no earlier month to compare against.`, tone: "neutral" });
  }
  for (const i of INDICATORS) {
    const x = ind[i.key];
    if (x.change === null || x.change < 0.005) continue;
    const before = p ? assessArea(p).indicators.find((y) => y.key === i.key)!.band : null;
    const crossed = before && before !== x.band && BAND_SEVERITY[x.band] < BAND_SEVERITY[before] ? `, moving from ${before} to ${x.band}` : "";
    achievements.push({ text: `${NAME[i.key]} rose ${ppAbs(x.change)} to ${pct(x.value)}${crossed}.`, tone: "good" });
  }
  if (p && k.studentsReached > p.studentsReached) {
    achievements.push({ text: `${n(k.studentsReached)} students are in schools running PBL, ${n(k.studentsReached - p.studentsReached)} more than in ${prevLabel}.`, tone: "good" });
  }
  if (up.length) {
    achievements.push({
      text: `${plural(up.length, childWord)} moved up at least one band: ${up.slice(0, 5).map((m) => `${m.row.label} (${m.before} → ${m.after})`).join(", ")}${up.length > 5 ? ` and ${up.length - 5} more` : ""}.`,
      tone: "good",
    });
  }
  if (review.leading.length) {
    const lead = review.leading.slice(0, 3).map((row) => {
      const w = [...row.assessment.indicators].sort((x, y) => (x.value ?? 0) - (y.value ?? 0))[0];
      return `${row.label} (${row.assessment.status}; lowest indicator ${LOWER[w.key]} ${pct(w.value)})`;
    });
    achievements.push({ text: `Leading ${plural(lead.length, childWord).replace(/^\d+ /, "")}: ${lead.join(", ")}.`, tone: "good" });
  }

  // Month-on-month changes
  const changes: SummaryItem[] = [];
  if (p && prevLabel) {
    for (const i of INDICATORS) {
      const x = ind[i.key];
      changes.push({
        text: `${NAME[i.key]}: ${pct(i.pick(p))} → ${pct(x.value)} (${x.change !== null ? pp(x.change) : "—"}), now ${x.band}.`,
        tone: x.change === null ? "neutral" : x.change >= 0 ? "good" : "bad",
      });
    }
    const d = review.decomposition;
    if (d && Math.abs(d.total) >= 0.0005) {
      const reach = Math.round(d.reach * 1000) / 1000;
      const session = Math.round(d.total * 1000) / 1000 - reach;
      changes.push({
        text: `Of the ${pp(Math.round(d.total * 1000) / 1000)} change in attendance, ${pp(reach)} came from ${reach >= 0 ? "more" : "fewer"} schools running PBL and ${pp(session)} from attendance in schools that ran it (${pct(p.attendanceRateParticipating)} → ${pct(k.attendanceRateParticipating)}).`,
        tone: "neutral",
      });
    }
    changes.push({
      text: `Schools running PBL: ${n(p.participatingSchools)} → ${n(k.participatingSchools)}; schools submitting evidence: ${n(p.evidenceSchools)} → ${n(k.evidenceSchools)}.`,
      tone: "neutral",
    });
  }

  // Risks
  const risks: SummaryItem[] = [{ text: a.reasons[0], tone: a.status === "On Track" ? "good" : "bad" }];
  if (review.children.length > 1 && review.childLevel !== "school") {
    const byBand = BANDS.map((b) => `${review.children.filter((r) => r.assessment.status === b).length} ${b}`).join(", ");
    risks.push({ text: `Of ${plural(review.children.length, childWord)}: ${byBand}.`, tone: "neutral" });
  }
  if (down.length) {
    risks.push({
      text: `${plural(down.length, childWord)} slipped at least one band: ${down.slice(0, 5).map((m) => `${m.row.label} (${m.before} → ${m.after})`).join(", ")}${down.length > 5 ? ` and ${down.length - 5} more` : ""}.`,
      tone: "bad",
    });
  }
  const declining = review.children
    .filter((r) => r.priority.declined.length && (review.childLevel === "school" || !r.priority.smallSample))
    .sort((x, y) => y.priority.score - x.priority.score);
  for (const r of declining.slice(0, 3)) {
    const what = r.assessment.indicators
      .filter((i) => r.priority.declined.includes(i.key) && i.change !== null)
      .map((i) => `${LOWER[i.key]} ${pp(i.change!)}`)
      .join(", ");
    risks.push({ text: `${r.label} is falling: ${what}.`, tone: "bad", area: areaOf(r) });
  }
  if (lists.stopped.length) risks.push({ text: `${plural(lists.stopped.length, "school")} ran PBL in ${prevLabel} but not in ${monthLabel(f.month)}.`, tone: "bad" });
  if (lists.noEvidence.length) risks.push({ text: `${plural(lists.noEvidence.length, "school")} ran PBL this month without submitting evidence.`, tone: "bad" });
  if (lists.neverRan.length) risks.push({ text: `${plural(lists.neverRan.length, "school")} ${lists.neverRan.length === 1 ? "has" : "have"} not run PBL in any month to date.`, tone: "bad" });

  // Priorities
  const priorities = review.followUp.map((row, i) => ({
    rank: i + 1,
    row,
    item: { text: `${row.label} (${row.assessment.status}): ${row.priority.reason}`, tone: "bad" as const, area: areaOf(row) },
  }));

  // Discussion prompts: deterministic rules over the findings above
  const discussion: SummaryItem[] = [];
  const dd = review.decomposition;
  if (dd && dd.reach > 0 && Math.abs(dd.reach) > Math.abs(dd.session) * 2) {
    discussion.push({
      text: `Most of the attendance gain came from more schools running PBL, not from better-attended sessions (${pct(p!.attendanceRateParticipating)} → ${pct(k.attendanceRateParticipating)} where PBL ran). What will raise attendance in sessions that already happen?`,
      tone: "neutral",
    });
  }
  if (priorities[0]) {
    const top = priorities[0].row;
    const all3 = INDICATORS.every((i) => top.priority.gaps[i.key] > 0);
    discussion.push({
      text: `${top.label} is first on the follow-up list${all3 ? ", below target on all three indicators" : ""}${top.priority.declined.length ? " and falling" : ""}. Who visits before the next review, and what support do they take?`,
      tone: "neutral",
      area: areaOf(top),
    });
  }
  if (lists.stopped.length) {
    discussion.push({ text: `${plural(lists.stopped.length, "school")} stopped running PBL this month. Is this a reporting gap or a real drop-off, and who confirms it?`, tone: "neutral" });
  }
  if (lists.noEvidence.length && weakest?.key !== "evidence" && (k.evidenceRateOfParticipating ?? 1) < 0.9) {
    discussion.push({ text: `${plural(lists.noEvidence.length, "school")} ran PBL without submitting evidence (${pct(k.evidenceRateOfParticipating)} of schools that ran it did submit). Is the evidence process itself the barrier?`, tone: "neutral" });
  } else if (weakest?.key === "evidence") {
    discussion.push({ text: `Evidence submission is the weakest indicator at ${pct(k.evidenceRate)}. What is stopping schools that ran PBL from submitting evidence?`, tone: "neutral" });
  }
  if (lists.lowAttendance.length) {
    discussion.push({
      text: `${plural(lists.lowAttendance.length, "school")} ran PBL but reported attendance under ${Math.round(LOW_ATTENDANCE_CHECK * 100)}%. Agree who checks these entries before the figures are used in donor reports.`,
      tone: "neutral",
    });
  }
  if (review.smallSampleWatch.length) {
    discussion.push({
      text: `${plural(review.smallSampleWatch.length, childWord)} with fewer than ${MIN_SAMPLE_SCHOOLS} schools ${review.smallSampleWatch.length === 1 ? "is" : "are"} not On Track and not ranked. How should these be reviewed?`,
      tone: "neutral",
    });
  }

  // Grants relevant to this scope
  const grants: SummaryItem[] = [];
  if (grantInput) {
    for (const g of grantInput.grants) {
      if (!reportableMonths(g, months).includes(f.month)) continue;
      if (f.district && !g.coveredDistricts.includes(f.district)) continue;
      const s = buildFactSheet(grantInput, g.grantId, f.month);
      const fin = s.finance;
      const parts = [`${g.grantName} (${g.donor}): ${s.assessment.status}`];
      if (s.report) parts.push(`report “${s.report.reportStatus}”, due ${s.report.reportDueDate}`);
      if (fin) parts.push(`${pct(fin.totals.rate)} of budget used with ${pct(fin.totals.expectedRate)} of the period elapsed`);
      grants.push({ text: `${parts.join("; ")}.`, tone: s.assessment.status === "On Track" ? "good" : "bad" });
      if (s.report?.reportStatus === "Needs revision") {
        discussion.push({ text: `${g.grantName}'s ${monthLabel(f.month)} report is marked “Needs revision”. Who owns the revision, and by when?`, tone: "neutral" });
      }
    }
    const closing = grantInput.grants.filter((g) => g.periodEnd.startsWith(f.month));
    if (closing.length) {
      discussion.push({
        text: `${closing.map((g) => g.grantName).join(", ")} ${closing.length === 1 ? "closes" : "close"} this month with budget unspent. Agree the explanation for donors before the final reports.`,
        tone: "neutral",
      });
    }
  }

  // Data notes
  const dataNotes: SummaryItem[] = [];
  if (lists.lowAttendance.length) dataNotes.push({ text: `${plural(lists.lowAttendance.length, "school")} reported attendance under ${Math.round(LOW_ATTENDANCE_CHECK * 100)}% while running PBL; listed in the export for checking.`, tone: "neutral" });
  if (review.smallSampleWatch.length) {
    dataNotes.push({
      text: `${plural(review.smallSampleWatch.length, childWord)} with fewer than ${MIN_SAMPLE_SCHOOLS} schools ${review.smallSampleWatch.length === 1 ? "is" : "are"} reported separately because one school swings their rates.`,
      tone: "neutral",
    });
  }
  const mismatch = declaredScopeMismatchShare(records, f.month);
  if (mismatch !== null) {
    dataNotes.push({
      text: `Across the programme, ${pct(mismatch)} of schools that ran PBL this month reported attendance in classes or subjects they did not list; figures use the attendance numbers.`,
      tone: "neutral",
    });
  }
  dataNotes.push({ text: "All data is synthetic and for assessment use only.", tone: "neutral" });

  return {
    scopeLabel: review.scopeLabel,
    month: f.month,
    monthLabel: monthLabel(f.month),
    prevMonth: review.prevMonth,
    headline,
    status: a.status,
    achievements,
    changes,
    risks,
    priorities,
    discussion,
    grants,
    dataNotes,
    schoolLists: lists,
    review,
  };
}

export function summaryToMarkdown(s: ReviewSummary): string {
  const out: string[] = [`# Monthly PBL review: ${s.scopeLabel}, ${s.monthLabel}`, "", `**${s.headline}**`, ""];
  const section = (title: string, items: SummaryItem[]) => {
    if (!items.length) return;
    out.push(`## ${title}`, "", ...items.map((i) => `- ${i.text}`), "");
  };
  section("Achievements", s.achievements);
  section(`Changes since ${s.prevMonth ? monthLabel(s.prevMonth) : "last month"}`, s.changes);
  section("Risks and gaps", s.risks);
  if (s.priorities.length) out.push("## Priority areas for follow-up", "", ...s.priorities.map((p) => `${p.rank}. ${p.item.text}`), "");
  section("Grant reporting", s.grants);
  section("Discussion points", s.discussion);
  const counts = (Object.keys(SCHOOL_LISTS) as SchoolListKey[]).filter((k) => s.schoolLists[k].length).map((k) => `- ${SCHOOL_LISTS[k]}: ${s.schoolLists[k].length}`);
  if (counts.length) out.push("## School follow-up lists (see CSV export)", "", ...counts, "");
  section("Data notes", s.dataNotes);
  return out.join("\n");
}

export function schoolListsToCsv(s: ReviewSummary): string {
  const esc = (v: string | number | boolean | null) => {
    const str = v === null ? "" : String(v);
    return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
  };
  const header = ["list", "district", "block", "school_code", "school_name", "ran_pbl", "evidence_submitted", "attendance_rate", "months_ran_to_date", "reporting_month"];
  const rows = (Object.keys(SCHOOL_LISTS) as SchoolListKey[]).flatMap((k) =>
    s.schoolLists[k].map((r) =>
      [SCHOOL_LISTS[k], r.district, r.block, r.schoolCode, r.schoolName, r.ranPbl ? "Yes" : "No", r.evidence ? "Yes" : "No", r.attendanceRate === null ? null : r.attendanceRate.toFixed(4), r.monthsRanToDate, s.month]
        .map(esc)
        .join(","),
    ),
  );
  return [header.join(","), ...rows].join("\n");
}
