"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Band } from "@/domain/types";
import { BAND_SEVERITY } from "@/domain/risk";
import { int, pct, pp } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

export interface GeoTableRow {
  key: string;
  label: string;
  href: string | null;
  schools: number;
  participation: number | null;
  evidence: number | null;
  attendance: number | null;
  attendanceChange: number | null;
  status: Band;
  smallSample: boolean;
  score: number;
  /** One-line reason shown under the label. */
  note: string;
}

type SortKey = "priority" | "label" | "schools" | "participation" | "evidence" | "attendance" | "attendanceChange" | "status";

const COLUMNS: { key: SortKey; label: string; numeric?: boolean }[] = [
  { key: "label", label: "Area" },
  { key: "schools", label: "Schools", numeric: true },
  { key: "participation", label: "Participation", numeric: true },
  { key: "evidence", label: "Evidence", numeric: true },
  { key: "attendance", label: "Attendance", numeric: true },
  { key: "attendanceChange", label: "Attendance Δ", numeric: true },
  { key: "status", label: "Status" },
  { key: "priority", label: "Priority", numeric: true },
];

function compare(a: GeoTableRow, b: GeoTableRow, key: SortKey): number {
  switch (key) {
    case "label":
      return a.label.length - b.label.length || a.label.localeCompare(b.label);
    case "status":
      return BAND_SEVERITY[a.status] - BAND_SEVERITY[b.status];
    case "priority":
      return a.score - b.score;
    default:
      return (a[key] ?? -1) - (b[key] ?? -1);
  }
}

export function GeoTable({ rows, levelLabel, showSchools = true }: { rows: GeoTableRow[]; levelLabel: string; showSchools?: boolean }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "priority", desc: true });
  const columns = showSchools ? COLUMNS : COLUMNS.filter((c) => c.key !== "schools");
  const sorted = useMemo(() => {
    const out = [...rows].sort((a, b) => compare(a, b, sort.key));
    return sort.desc ? out.reverse() : out;
  }, [rows, sort]);

  const maxScore = Math.max(1, ...rows.map((r) => r.score));

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <caption className="sr-only">{levelLabel} performance, sortable</caption>
        <thead>
          <tr className="border-b border-line text-xs text-muted">
            {columns.map((c) => {
              const activeCol = sort.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={activeCol ? (sort.desc ? "descending" : "ascending") : "none"}
                  className={`py-2 pr-3 font-medium ${c.numeric ? "text-right" : ""}`}
                >
                  <button
                    type="button"
                    className={`inline-flex items-center gap-1 hover:text-ink ${activeCol ? "text-ink" : ""}`}
                    onClick={() => setSort((s) => ({ key: c.key, desc: s.key === c.key ? !s.desc : c.key !== "label" }))}
                  >
                    {c.key === "label" ? levelLabel : c.label}
                    <span aria-hidden className="text-[9px]">{activeCol ? (sort.desc ? "▼" : "▲") : ""}</span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="tabular">
          {sorted.map((r) => (
            <tr key={r.key} className="border-b border-line align-top last:border-0 hover:bg-surface-2">
              <td className="max-w-[280px] py-2.5 pr-3">
                {r.href ? (
                  <Link href={r.href} scroll={false} className="font-medium text-accent-ink hover:underline">
                    {r.label}
                  </Link>
                ) : (
                  <span className="font-medium">{r.label}</span>
                )}
                {r.smallSample && (
                  <span className="ml-2 rounded border border-line px-1 py-px text-[10px] font-medium text-muted" title="Fewer than 5 schools: not ranked against larger areas">
                    small sample
                  </span>
                )}
                <div className="mt-0.5 text-xs leading-snug text-muted">{r.note}</div>
              </td>
              {showSchools && <td className="py-2.5 pr-3 text-right">{int(r.schools)}</td>}
              <td className="py-2.5 pr-3 text-right">{pct(r.participation)}</td>
              <td className="py-2.5 pr-3 text-right">{pct(r.evidence)}</td>
              <td className="py-2.5 pr-3 text-right">{pct(r.attendance)}</td>
              <td
                className={`py-2.5 pr-3 text-right ${
                  r.attendanceChange !== null && r.attendanceChange <= -0.0005 ? "text-delta-down" : r.attendanceChange === null ? "text-muted" : "text-ink-2"
                }`}
              >
                {pp(r.attendanceChange)}
              </td>
              <td className="py-2.5 pr-3">
                <StatusBadge band={r.status} />
              </td>
              <td className="py-2.5 text-right">
                {r.score > 0 ? (
                  <span className="inline-flex items-center justify-end gap-2" title={`Priority score ${Math.round(r.score).toLocaleString("en-IN")}`}>
                    <span className="h-1.5 w-14 overflow-hidden rounded-full bg-surface-2">
                      <span className="block h-full rounded-full bg-accent" style={{ width: `${(r.score / maxScore) * 100}%` }} />
                    </span>
                    <span className="w-12 text-xs text-ink-2">{int(r.score)}</span>
                  </span>
                ) : (
                  <span className="text-xs text-muted">—</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
