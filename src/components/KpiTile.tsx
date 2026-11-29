import type { Band } from "@/domain/types";
import { StatusBadge } from "./StatusBadge";

interface Props {
  label: string;
  value: string;
  /** Signed change text, e.g. "+8.5pp". */
  delta?: string | null;
  /** Direction of the change; for every metric here, up is good. */
  deltaDirection?: "up" | "down" | "flat" | null;
  deltaLabel?: string;
  band?: Band;
  detail?: React.ReactNode;
}

export function KpiTile({ label, value, delta, deltaDirection, deltaLabel, band, detail }: Props) {
  const deltaColor = deltaDirection === "up" ? "text-delta-up" : deltaDirection === "down" ? "text-delta-down" : "text-muted";
  const arrow = deltaDirection === "up" ? "▲" : deltaDirection === "down" ? "▼" : "";
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[13px] font-medium text-ink-2">{label}</h3>
        {band && <StatusBadge band={band} />}
      </div>
      <div className="text-[28px] leading-none font-semibold tracking-tight">{value}</div>
      {delta && (
        <div className="text-xs">
          <span className={`font-medium ${deltaColor}`}>
            {arrow && <span aria-hidden className="mr-0.5 text-[9px]">{arrow}</span>}
            {delta}
          </span>
          {deltaLabel && <span className="text-muted"> {deltaLabel}</span>}
        </div>
      )}
      {detail && <div className="text-xs leading-relaxed text-muted">{detail}</div>}
    </div>
  );
}

export function direction(x: number | null | undefined): "up" | "down" | "flat" | null {
  if (x === null || x === undefined) return null;
  if (Math.abs(x) < 0.0005) return "flat";
  return x > 0 ? "up" : "down";
}
