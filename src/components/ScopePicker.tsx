"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

interface Props {
  months: { value: string; label: string }[];
  districts: string[];
  month: string;
  district: string | null;
}

/** Month + district picker for the review summary. */
export function ScopePicker({ months, districts, month, district }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const go = (m: string, d: string | null) => {
    const q = new URLSearchParams({ month: m });
    if (d) q.set("district", d);
    startTransition(() => router.push(`${pathname}?${q}`, { scroll: false }));
  };
  const selectClass =
    "h-9 min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <div className="no-print flex flex-wrap items-end gap-3" aria-busy={pending}>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium tracking-wide text-muted uppercase">Month</span>
        <select className={selectClass} value={month} onChange={(e) => go(e.target.value, district)}>
          {months.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium tracking-wide text-muted uppercase">Scope</span>
        <select className={selectClass} value={district ?? ""} onChange={(e) => go(month, e.target.value || null)}>
          <option value="">All districts</option>
          {districts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <span className={`h-9 text-xs leading-9 text-muted transition-opacity ${pending ? "opacity-100" : "opacity-0"}`} role="status">
        Updating…
      </span>
    </div>
  );
}
