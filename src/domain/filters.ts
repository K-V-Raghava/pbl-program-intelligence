import { GRADES, SUBJECTS, type Grade, type Month, type SchoolMonthRecord, type Subject } from "./types";

/** Everything the Program Review screen can be filtered by. Lives in the URL so a view can be shared before a meeting. */
export interface ReviewFilter {
  month: Month;
  district: string | null;
  block: string | null;
  grade: Grade | null;
  subject: Subject | null;
}

export interface FilterOptions {
  months: Month[];
  districts: string[];
  blocksByDistrict: Record<string, string[]>;
}

/** "District B" before "District AA": shorter labels first, then alphabetical. */
export function naturalCompare(a: string, b: string) {
  return a.length - b.length || a.localeCompare(b);
}

export function filterOptions(records: readonly SchoolMonthRecord[], months: readonly Month[]): FilterOptions {
  const blocks = new Map<string, Set<string>>();
  for (const r of records) {
    if (!blocks.has(r.district)) blocks.set(r.district, new Set());
    blocks.get(r.district)!.add(r.block);
  }
  const districts = [...blocks.keys()].sort(naturalCompare);
  return {
    months: [...months].sort(),
    districts,
    blocksByDistrict: Object.fromEntries(districts.map((d) => [d, [...blocks.get(d)!].sort()])),
  };
}

type Params = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/**
 * Turn untrusted query parameters into a valid filter. Unknown values are dropped rather than
 * erroring, so an old or hand-edited link still opens a sensible view. A block implies its district.
 */
export function parseFilter(params: Params, options: FilterOptions): ReviewFilter {
  const latest = options.months.at(-1)!;
  const monthParam = first(params.month);
  const month = monthParam && options.months.includes(monthParam) ? monthParam : latest;

  let district = first(params.district);
  if (district && !options.districts.includes(district)) district = null;

  let block = first(params.block);
  if (block) {
    const owner = options.districts.find((d) => options.blocksByDistrict[d].includes(block!));
    if (!owner || (district && owner !== district)) block = null;
    else district = owner;
  }

  const gradeNum = Number(first(params.grade));
  const grade = (GRADES as readonly number[]).includes(gradeNum) ? (gradeNum as Grade) : null;
  const subjectParam = first(params.subject);
  const subject = (SUBJECTS as readonly string[]).includes(subjectParam ?? "") ? (subjectParam as Subject) : null;

  return { month, district, block, grade, subject };
}

/** Query string for a filter, omitting defaults so links stay short. */
export function filterToQuery(f: ReviewFilter, latestMonth: Month): string {
  const q = new URLSearchParams();
  if (f.month !== latestMonth) q.set("month", f.month);
  if (f.district) q.set("district", f.district);
  if (f.block) q.set("block", f.block);
  if (f.grade) q.set("grade", String(f.grade));
  if (f.subject) q.set("subject", f.subject);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function monthLabel(month: Month, style: "long" | "short" = "long") {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: style, year: "numeric", timeZone: "UTC" });
}
