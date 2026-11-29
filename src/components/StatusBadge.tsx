import type { Band } from "@/domain/types";

const STYLE: Record<Band, { color: string; icon: React.ReactNode }> = {
  "On Track": {
    color: "var(--good)",
    icon: <path d="M4.5 8.2 7 10.5l4.5-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />,
  },
  Behind: {
    color: "var(--warning)",
    icon: <path d="M4.5 8h7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  },
  "At Risk": {
    color: "var(--serious)",
    icon: (
      <>
        <path d="M8 4.5v4.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="8" cy="11.2" r="1" fill="currentColor" />
      </>
    ),
  },
  Critical: {
    color: "var(--critical)",
    icon: <path d="m5.3 5.3 5.4 5.4m0-5.4-5.4 5.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />,
  },
  "No data": {
    color: "var(--axis)",
    icon: <circle cx="8" cy="8" r="1.2" fill="currentColor" />,
  },
};

/** Status is never color alone: icon + label, colored mark beside ink-colored text. */
export function StatusBadge({ band, size = "sm", label }: { band: Band; size?: "sm" | "md"; label?: string }) {
  const s = STYLE[band];
  const dim = size === "md" ? 18 : 15;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-medium text-ink ${size === "md" ? "text-sm" : "text-xs"}`}>
      <svg width={dim} height={dim} viewBox="0 0 16 16" aria-hidden className="shrink-0">
        <circle cx="8" cy="8" r="8" fill={s.color} />
        <g color={band === "Behind" ? "#0b0b0b" : "#ffffff"}>{s.icon}</g>
      </svg>
      {label ?? band}
    </span>
  );
}
