"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { filterToQuery, monthLabel, type FilterOptions, type ReviewFilter } from "@/domain/filters";

const GRADE_OPTIONS = [
  ["", "All grades"],
  ["6", "Class 6"],
  ["7", "Class 7"],
  ["8", "Class 8"],
] as const;
const SUBJECT_OPTIONS = [
  ["", "All subjects"],
  ["science", "Science"],
  ["math", "Math"],
] as const;

function Select(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly (readonly [string, string])[];
  disabled?: boolean;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[11px] font-medium tracking-wide text-muted uppercase">{props.label}</span>
      <select
        className="h-9 min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
        value={props.value}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FilterBar({ filter, options }: { filter: ReviewFilter; options: FilterOptions }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const latest = options.months.at(-1)!;

  const go = (next: ReviewFilter) =>
    startTransition(() => router.push(`${pathname}${filterToQuery(next, latest)}`, { scroll: false }));

  const blocks = filter.district ? options.blocksByDistrict[filter.district] : [];
  const isDefault = !filter.district && !filter.grade && !filter.subject && filter.month === latest;

  return (
    <div className="z-20 -mx-4 lg:sticky lg:top-0 border-b border-line bg-page/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6" aria-busy={pending}>
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto]">
        <Select
          label="Month"
          value={filter.month}
          onChange={(month) => go({ ...filter, month })}
          options={options.months.map((m) => [m, monthLabel(m)] as const)}
        />
        <Select
          label="District"
          value={filter.district ?? ""}
          onChange={(d) => go({ ...filter, district: d || null, block: null })}
          options={[["", "All districts"], ...options.districts.map((d) => [d, d] as const)]}
        />
        <Select
          label="Block"
          value={filter.block ?? ""}
          disabled={!filter.district}
          onChange={(b) => go({ ...filter, block: b || null })}
          options={[
            ["", filter.district ? "All blocks" : "Pick a district first"],
            ...blocks.map((b) => [b, b.replace(`${filter.district} - `, "")] as const),
          ]}
        />
        <Select
          label="Grade"
          value={filter.grade ? String(filter.grade) : ""}
          onChange={(g) => go({ ...filter, grade: g ? (Number(g) as ReviewFilter["grade"]) : null })}
          options={GRADE_OPTIONS}
        />
        <Select
          label="Subject"
          value={filter.subject ?? ""}
          onChange={(s) => go({ ...filter, subject: (s || null) as ReviewFilter["subject"] })}
          options={SUBJECT_OPTIONS}
        />
        <div className="flex h-9 items-center gap-3">
          <button
            type="button"
            disabled={isDefault}
            onClick={() => go({ month: latest, district: null, block: null, grade: null, subject: null })}
            className="h-9 rounded-lg px-3 text-sm font-medium text-accent-ink hover:bg-surface-2 disabled:text-muted disabled:hover:bg-transparent"
          >
            Reset
          </button>
          <span className={`text-xs text-muted transition-opacity ${pending ? "opacity-100" : "opacity-0"}`} role="status">
            Updating…
          </span>
        </div>
      </div>
    </div>
  );
}
