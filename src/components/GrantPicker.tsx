"use client";

import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";

interface Props {
  grants: { id: string; label: string; months: { value: string; label: string }[] }[];
  grantId: string;
  month: string;
}

export function GrantPicker({ grants, grantId, month }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const current = grants.find((g) => g.id === grantId)!;

  const go = (g: string, m: string) =>
    startTransition(() => router.push(`${pathname}?${new URLSearchParams({ grant: g, month: m })}`, { scroll: false }));

  const selectClass =
    "h-9 min-w-0 rounded-lg border border-line bg-surface px-2.5 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent";
  return (
    <div className="flex flex-wrap items-end gap-3" aria-busy={pending}>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium tracking-wide text-muted uppercase">Grant</span>
        <select
          className={selectClass}
          value={grantId}
          onChange={(e) => {
            const next = grants.find((g) => g.id === e.target.value)!;
            go(next.id, next.months.some((m) => m.value === month) ? month : next.months.at(-1)!.value);
          }}
        >
          {grants.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium tracking-wide text-muted uppercase">Reporting month</span>
        <select className={selectClass} value={month} onChange={(e) => go(grantId, e.target.value)}>
          {current.months.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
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
