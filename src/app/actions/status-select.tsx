"use client";

import { useState, useTransition } from "react";
import { ACTION_STATUSES, type ActionStatus } from "@/domain/actions";
import { updateActionStatus } from "@/server/mutations";

const LABEL: Record<ActionStatus, string> = { open: "Open", in_progress: "In progress", done: "Done", dropped: "Dropped" };

export function StatusSelect({ id, status, title }: { id: string; status: ActionStatus; title: string }) {
  const [value, setValue] = useState(status);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex flex-col items-start gap-1">
      <select
        aria-label={`Status of: ${title}`}
        value={value}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as ActionStatus;
          const before = value;
          setValue(next);
          setError(null);
          startTransition(async () => {
            const res = await updateActionStatus(id, next);
            if (!res.ok) {
              setValue(before);
              setError(res.error ?? "Not saved");
            }
          });
        }}
        className="h-8 rounded-lg border border-line bg-surface px-2 text-xs text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
      >
        {ACTION_STATUSES.map((s) => (
          <option key={s} value={s}>
            {LABEL[s]}
          </option>
        ))}
      </select>
      {error && <span className="text-[11px] text-delta-down">{error}</span>}
    </div>
  );
}
