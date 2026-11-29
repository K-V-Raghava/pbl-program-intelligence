import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import type { ActionDraft } from "@/domain/actions";
import { monthLabel } from "@/domain/filters";
import { getActionsForMonth } from "@/server/actions-store";
import { DataNotLoadedError, getRecords } from "@/server/repository";
import { StatusSelect } from "./status-select";

export const metadata: Metadata = { title: "Actions · PBL Program Intelligence" };

export default function Page(props: PageProps<"/actions">) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-xl bg-surface-2" aria-busy="true" aria-label="Loading actions" />}>
      <Actions searchParams={props.searchParams} />
    </Suspense>
  );
}

const PRIORITY_STYLE: Record<ActionDraft["priority"], string> = {
  P1: "border-critical text-ink",
  P2: "border-serious text-ink",
  P3: "border-line text-ink-2",
};

function scopeHref(a: ActionDraft): string | null {
  const q = new URLSearchParams({ month: a.month });
  if (a.scope.grantIds?.length) return `/grants?${new URLSearchParams({ grant: a.scope.grantIds[0], month: a.month })}`;
  if (a.scope.block) q.set("block", a.scope.block);
  else if (a.scope.district) q.set("district", a.scope.district);
  if (a.scope.grade) q.set("grade", String(a.scope.grade));
  if (a.scope.subject) q.set("subject", a.scope.subject);
  return `/?${q}`;
}

const formatDate = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  return `${d.getUTCDate()} ${d.toLocaleString("en-US", { month: "short", timeZone: "UTC" })} ${d.getUTCFullYear()}`;
};

async function Actions({ searchParams }: { searchParams: PageProps<"/actions">["searchParams"] }) {
  let months: string[];
  try {
    months = (await getRecords()).months;
  } catch (err) {
    if (err instanceof DataNotLoadedError) return <p className="text-sm text-ink-2">No data loaded. Run <code>npm run ingest</code>.</p>;
    throw err;
  }
  const param = (await searchParams).month;
  const month = typeof param === "string" && months.includes(param) ? param : months.at(-1)!;
  const actions = await getActionsForMonth(month);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Actions</h1>
        <nav aria-label="Reporting month" className="flex gap-1 rounded-lg border border-line bg-surface p-1 text-sm">
          {months.map((m) => (
            <Link
              key={m}
              href={`/actions?month=${m}`}
              aria-current={m === month ? "page" : undefined}
              className={`rounded-md px-3 py-1 ${m === month ? "bg-surface-2 font-medium text-ink" : "text-ink-2 hover:text-ink"}`}
            >
              {monthLabel(m, "short")}
            </Link>
          ))}
        </nav>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line bg-surface">
        <table className="w-full min-w-[820px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs text-muted">
              <th className="px-4 py-2.5 font-medium">Priority</th>
              <th className="px-4 py-2.5 font-medium">Action</th>
              <th className="px-4 py-2.5 font-medium">Owner</th>
              <th className="px-4 py-2.5 font-medium">Due</th>
              <th className="px-4 py-2.5 font-medium">Linked metric</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {actions.map((a) => {
              const href = scopeHref(a);
              return (
                <tr key={a.id} className={`border-b border-line align-top last:border-0 ${a.status === "done" || a.status === "dropped" ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3">
                    <span className={`tabular inline-block rounded border-l-[3px] bg-surface-2 px-1.5 py-0.5 text-xs font-semibold ${PRIORITY_STYLE[a.priority]}`}>{a.priority}</span>
                  </td>
                  <td className="max-w-[380px] px-4 py-3">
                    <div className="font-medium">{a.title}</div>
                    <div className="mt-0.5 text-xs leading-snug text-muted">{a.detail}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-2">{a.ownerRole}</td>
                  <td className="tabular px-4 py-3 whitespace-nowrap text-ink-2">{formatDate(a.dueDate)}</td>
                  <td className="px-4 py-3 text-ink-2">
                    {href ? (
                      <Link href={href} className="text-accent-ink hover:underline">
                        {a.linkedMetric}
                      </Link>
                    ) : (
                      a.linkedMetric
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <StatusSelect id={a.id} status={a.status} title={a.title} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {actions.length === 0 && <p className="px-4 py-6 text-sm text-ink-2">No actions for {monthLabel(month)}.</p>}
      </div>
      <p className="text-xs text-muted">Generated by rules from the {monthLabel(month)} review. Status changes are saved.</p>
    </div>
  );
}
