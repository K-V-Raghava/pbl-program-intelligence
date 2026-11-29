import { assessArea, type AreaAssessment } from "./assess";
import { naturalCompare, type ReviewFilter } from "./filters";
import {
  addSums,
  decomposeAttendanceChange,
  kpis,
  previousMonth,
  recordSums,
  ZERO_SUMS,
  type Kpis,
  type Slice,
  type Sums,
} from "./metrics";
import { priorityOf, type PriorityBreakdown } from "./priority";
import type { Month, SchoolMonthRecord } from "./types";

export type Level = "programme" | "district" | "block" | "school";

export interface GeoRow {
  key: string;
  label: string;
  level: Exclude<Level, "programme">;
  kpis: Kpis;
  prev: Kpis | null;
  assessment: AreaAssessment;
  priority: PriorityBreakdown;
}

export interface Review {
  filter: ReviewFilter;
  prevMonth: Month | null;
  level: Level;
  scopeLabel: string;
  kpis: Kpis;
  prev: Kpis | null;
  assessment: AreaAssessment;
  priority: PriorityBreakdown;
  /** Same geography and slice for every month, for the trend chart. */
  trend: { month: Month; kpis: Kpis }[];
  decomposition: ReturnType<typeof decomposeAttendanceChange>;
  childLevel: GeoRow["level"];
  children: GeoRow[];
  /** Ranked by priority score; excludes small samples (except at school level, where every row is one school). */
  followUp: GeoRow[];
  /** Strongest areas by their weakest indicator. */
  leading: GeoRow[];
  /** Small areas that are not On Track: real, but too small to rank against larger ones. */
  smallSampleWatch: GeoRow[];
}

function sliceOf(f: ReviewFilter): Slice {
  return { grades: f.grade ? [f.grade] : undefined, subjects: f.subject ? [f.subject] : undefined };
}

function inScope(r: SchoolMonthRecord, f: ReviewFilter) {
  return (!f.district || r.district === f.district) && (!f.block || r.block === f.block);
}

function childKey(r: SchoolMonthRecord, level: GeoRow["level"]) {
  return level === "district" ? r.district : level === "block" ? r.block : r.schoolCode;
}

function childLabel(r: SchoolMonthRecord, level: GeoRow["level"]) {
  if (level === "district") return r.district;
  if (level === "block") return r.block.replace(`${r.district} - `, "");
  return `${r.schoolName} · ${r.schoolCode}`;
}

function group(records: readonly SchoolMonthRecord[], month: Month | null, f: ReviewFilter, level: GeoRow["level"], slice: Slice) {
  const out = new Map<string, { label: string; sums: Sums }>();
  if (!month) return out;
  for (const r of records) {
    if (r.month !== month || !inScope(r, f)) continue;
    const s = recordSums(r, slice);
    if (!s) continue;
    const key = childKey(r, level);
    const entry = out.get(key) ?? { label: childLabel(r, level), sums: ZERO_SUMS };
    entry.sums = addSums(entry.sums, s);
    out.set(key, entry);
  }
  return out;
}

function scopeSums(records: readonly SchoolMonthRecord[], month: Month, f: ReviewFilter, slice: Slice): Sums {
  let total = ZERO_SUMS;
  for (const r of records) {
    if (r.month !== month || !inScope(r, f)) continue;
    const s = recordSums(r, slice);
    if (s) total = addSums(total, s);
  }
  return total;
}

/** Everything the Program Review screen shows, computed from normalized records. Pure and deterministic. */
export function buildReview(records: readonly SchoolMonthRecord[], months: readonly Month[], filter: ReviewFilter): Review {
  const slice = sliceOf(filter);
  const prevMonth = previousMonth(months, filter.month);
  const level: Level = filter.block ? "block" : filter.district ? "district" : "programme";
  const childLevel: GeoRow["level"] = filter.block ? "school" : filter.district ? "block" : "district";

  const curr = kpis(scopeSums(records, filter.month, filter, slice));
  const prev = prevMonth ? kpis(scopeSums(records, prevMonth, filter, slice)) : null;

  const now = group(records, filter.month, filter, childLevel, slice);
  const before = group(records, prevMonth, filter, childLevel, slice);
  const children: GeoRow[] = [...now].map(([key, { label, sums }]) => {
    const k = kpis(sums);
    const p = before.get(key) ? kpis(before.get(key)!.sums) : null;
    return { key, label, level: childLevel, kpis: k, prev: p, assessment: assessArea(k, p), priority: priorityOf(k, p) };
  });
  children.sort((a, b) => naturalCompare(a.label, b.label));

  const rankable = (row: GeoRow) => childLevel === "school" || !row.priority.smallSample;
  const followUp = children
    .filter((r) => rankable(r) && r.priority.score > 0)
    .sort((a, b) => b.priority.score - a.priority.score)
    .slice(0, 5);
  // Leading: Behind or better, never also on the follow-up list.
  const weakestValue = (r: GeoRow) => Math.min(...r.assessment.indicators.map((i) => i.value ?? 0));
  const leading = children
    .filter((r) => rankable(r) && !followUp.includes(r) && (r.assessment.status === "On Track" || r.assessment.status === "Behind"))
    .sort((a, b) => weakestValue(b) - weakestValue(a))
    .slice(0, 5);
  const smallSampleWatch =
    childLevel === "school"
      ? []
      : children
          .filter((r) => r.priority.smallSample && r.assessment.status !== "On Track")
          .sort((a, b) => b.priority.score - a.priority.score);

  const scopeLabel = filter.block
    ? filter.block
    : filter.district ?? "All districts";

  return {
    filter,
    prevMonth,
    level,
    scopeLabel,
    kpis: curr,
    prev,
    assessment: assessArea(curr, prev),
    priority: priorityOf(curr, prev),
    trend: [...months].sort().map((m) => ({ month: m, kpis: kpis(scopeSums(records, m, filter, slice)) })),
    decomposition: prev ? decomposeAttendanceChange(curr, prev) : null,
    childLevel,
    children,
    followUp,
    leading,
    smallSampleWatch,
  };
}
