"use client";

import { useEffect, useRef, useState } from "react";
import { RISK_THRESHOLDS } from "@/config/thresholds";
import { pct, pp } from "@/lib/format";

export interface TrendPoint {
  month: string;
  label: string;
  participation: number | null;
  evidence: number | null;
  attendance: number | null;
}

const SERIES = [
  { key: "participation", label: "PBL participation", color: "var(--series-1)" },
  { key: "evidence", label: "Evidence submission", color: "var(--series-2)" },
  { key: "attendance", label: "Attendance", color: "var(--series-3)" },
] as const;

const HEIGHT = 240;
const M = { top: 16, right: 64, bottom: 28, left: 44 };
/** Gridlines sit on the risk-band boundaries, so the chart reads against the same rules as the badges. */
const TICKS = [0, RISK_THRESHOLDS.atRisk, RISK_THRESHOLDS.behind, RISK_THRESHOLDS.onTrack, 1];

export function TrendChart({ points }: { points: TrendPoint[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(280, entry.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const plotW = width - M.left - M.right;
  const plotH = HEIGHT - M.top - M.bottom;
  const x = (i: number) => M.left + ((i + 0.5) * plotW) / points.length;
  const y = (v: number) => M.top + (1 - v) * plotH;
  const last = points.length - 1;

  // Direct end labels only where they don't collide; the legend and tooltip carry the rest.
  const ends = SERIES.map((s) => ({ ...s, v: points[last]?.[s.key] ?? null })).filter((s) => s.v !== null);
  const labelled = ends.filter((s) => ends.every((o) => o === s || Math.abs(y(o.v!) - y(s.v!)) >= 14));

  const indexAt = (clientX: number) => {
    const rect = ref.current!.getBoundingClientRect();
    const rel = clientX - rect.left - M.left;
    return Math.min(last, Math.max(0, Math.floor((rel / plotW) * points.length)));
  };

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <svg width="16" height="8" aria-hidden>
              <line x1="0" x2="16" y1="4" y2="4" stroke={s.color} strokeWidth="2" strokeLinecap="round" />
              <circle cx="8" cy="4" r="3" fill={s.color} />
            </svg>
            {s.label}
          </li>
        ))}
      </ul>
      <div
        ref={ref}
        className="relative outline-none focus-visible:ring-2 focus-visible:ring-accent"
        tabIndex={0}
        role="img"
        aria-label={`Trend of participation, evidence and attendance across ${points.map((p) => p.label).join(", ")}. Use arrow keys for values.`}
        onMouseMove={(e) => setActive(indexAt(e.clientX))}
        onMouseLeave={() => setActive(null)}
        onFocus={() => setActive(last)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setActive((a) => Math.max(0, (a ?? last) - 1));
          if (e.key === "ArrowRight") setActive((a) => Math.min(last, (a ?? 0) + 1));
        }}
      >
        <svg width={width} height={HEIGHT} className="block">
          {TICKS.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "var(--axis)" : "var(--grid)"} strokeWidth="1" />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="tabular fill-muted text-[11px]">
                {Math.round(t * 100)}%
              </text>
            </g>
          ))}
          {points.map((p, i) => (
            <text key={p.month} x={x(i)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted text-[11px]">
              {p.label}
            </text>
          ))}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + plotH} stroke="var(--axis)" strokeWidth="1" />}
          {SERIES.map((s) => {
            const pts = points.map((p, i) => [i, p[s.key]] as const).filter(([, v]) => v !== null) as [number, number][];
            return (
              <g key={s.key}>
                <path
                  d={pts.map(([i, v], j) => `${j ? "L" : "M"}${x(i)},${y(v)}`).join("")}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {pts.map(([i, v]) => (
                  <circle key={i} cx={x(i)} cy={y(v)} r={active === i ? 5.5 : 4} fill={s.color} stroke="var(--surface)" strokeWidth="2" />
                ))}
              </g>
            );
          })}
          {labelled.map((s) => (
            <text key={s.key} x={x(last) + 10} y={y(s.v!)} dy="0.32em" className="tabular fill-ink-2 text-[11px] font-medium">
              {pct(s.v)}
            </text>
          ))}
        </svg>
        {active !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-72 rounded-lg border border-line bg-surface p-3 text-xs shadow-lg"
            style={x(active) > width / 2 ? { right: width - x(active) + 12 } : { left: x(active) + 12 }}
          >
            <div className="mb-2 font-semibold text-ink">{points[active].label}</div>
            <ul className="space-y-1.5">
              {SERIES.map((s) => {
                const v = points[active][s.key];
                const prev = active > 0 ? points[active - 1][s.key] : null;
                return (
                  <li key={s.key} className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                    <span className="flex-1 text-ink-2">{s.label}</span>
                    <span className="tabular font-medium text-ink">{pct(v)}</span>
                    <span className="tabular w-12 text-right text-muted">{prev !== null && v !== null ? pp(v - prev) : ""}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">
        Gridlines mark the risk bands: On Track ≥{Math.round(RISK_THRESHOLDS.onTrack * 100)}% · Behind {Math.round(RISK_THRESHOLDS.behind * 100)}–
        {Math.round(RISK_THRESHOLDS.onTrack * 100)}% · At Risk {Math.round(RISK_THRESHOLDS.atRisk * 100)}–{Math.round(RISK_THRESHOLDS.behind * 100)}% ·
        Critical &lt;{Math.round(RISK_THRESHOLDS.atRisk * 100)}%
      </p>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-accent-ink">View as table</summary>
        <table className="tabular mt-2 w-full text-left">
          <thead className="text-muted">
            <tr>
              <th className="py-1 font-medium">Month</th>
              {SERIES.map((s) => (
                <th key={s.key} className="py-1 text-right font-medium">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.month} className="border-t border-line">
                <td className="py-1">{p.label}</td>
                {SERIES.map((s) => (
                  <td key={s.key} className="py-1 text-right">
                    {pct(p[s.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
