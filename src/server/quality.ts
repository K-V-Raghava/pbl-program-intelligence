import { desc, eq } from "drizzle-orm";
import { createDb } from "@/db/client";
import * as t from "@/db/schema";
import type { Severity } from "@/domain/types";

export interface IssueGroup {
  code: string;
  severity: Severity;
  count: number;
  items: { entity: string; month: string | null; message: string; source: string | null }[];
}

export interface QualityReport {
  run: { id: number; startedAt: string; finishedAt: string | null; files: { file: string; sha256: string }[]; counts: Record<string, number> };
  groups: IssueGroup[];
  totals: Record<Severity, number>;
}

let db: ReturnType<typeof createDb>["db"] | null = null;
const SEVERITY_ORDER: Record<Severity, number> = { error: 0, warning: 1, info: 2 };

/** Issues from the most recent ingest run, grouped by check. */
export async function getQualityReport(): Promise<QualityReport | null> {
  db ??= createDb().db;
  const [run] = await db.select().from(t.ingestRuns).orderBy(desc(t.ingestRuns.id)).limit(1);
  if (!run) return null;
  const rows = await db.select().from(t.dataQualityIssues).where(eq(t.dataQualityIssues.runId, run.id));

  const groups = new Map<string, IssueGroup>();
  const totals: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const r of rows) {
    totals[r.severity] += 1;
    const g = groups.get(r.code) ?? { code: r.code, severity: r.severity, count: 0, items: [] };
    g.count += 1;
    g.items.push({ entity: r.entity, month: r.month, message: r.message, source: r.source });
    groups.set(r.code, g);
  }
  return {
    run: {
      id: run.id,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      files: run.files as QualityReport["run"]["files"],
      counts: run.counts as Record<string, number>,
    },
    groups: [...groups.values()].sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.count - a.count),
    totals,
  };
}
