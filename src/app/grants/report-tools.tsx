"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { saveReportVersion } from "@/server/mutations";

interface Props {
  grantId: string;
  month: string;
  aiAvailable: boolean;
  aiOn: boolean;
  saved: { id: number; provider: string; ok: boolean; createdAt: string }[];
}

const button = "h-8 rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink hover:bg-surface-2 disabled:opacity-50";

/** AI on/off for the report text, and saving the shown version for audit. */
export function ReportTools({ grantId, month, aiAvailable, aiOn, saved }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const setAi = (on: boolean) => {
    const q = new URLSearchParams(params.toString());
    q.set("grant", grantId);
    q.set("month", month);
    if (on) q.set("ai", "on");
    else q.delete("ai");
    startTransition(() => router.push(`${pathname}?${q}`, { scroll: false }));
  };

  return (
    <div className="no-print flex flex-wrap items-center gap-2 text-xs">
      <div role="group" aria-label="Report writer" className="flex rounded-lg border border-line p-0.5">
        {[
          { on: false, label: "Template" },
          { on: true, label: "AI" },
        ].map((o) => (
          <button
            key={o.label}
            type="button"
            aria-pressed={aiOn === o.on}
            disabled={pending || (o.on && !aiAvailable)}
            title={o.on && !aiAvailable ? "Set AI_NARRATIVE_ENABLED=true to enable" : undefined}
            onClick={() => setAi(o.on)}
            className={`h-7 rounded-md px-2.5 font-medium disabled:opacity-40 ${aiOn === o.on ? "bg-surface-2 text-ink" : "text-ink-2"}`}
          >
            {o.label}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={button}
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const res = await saveReportVersion(grantId, month, aiOn);
            setMessage(res.ok ? `Saved as version ${res.id}` : (res.error ?? "Not saved"));
          })
        }
      >
        Save version
      </button>
      {(message || saved.length > 0) && (
        <span className="text-muted" title={saved.map((s) => `#${s.id} ${s.createdAt} ${s.provider}${s.ok ? "" : " (failed check)"}`).join("\n")}>
          {message ?? `${saved.length} saved`}
        </span>
      )}
    </div>
  );
}
