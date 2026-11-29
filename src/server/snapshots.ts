import { and, desc, eq } from "drizzle-orm";
import { createDb } from "@/db/client";
import * as t from "@/db/schema";
import { buildFactSheet, type FactSheet } from "@/domain/factsheet";
import { generateReport, type GeneratedReport } from "@/domain/narrative/generate";
import { createLlmProvider, llmAvailable } from "./llm-provider";
import { getGrantInputs } from "./repository";

let db: ReturnType<typeof createDb>["db"] | null = null;
const conn = () => (db ??= createDb().db);

/** Build the fact sheet and report for a grant and month. AI is used only when enabled and requested. */
export async function buildGrantReport(grantId: string, month: string, wantAi: boolean): Promise<{ sheet: FactSheet; report: GeneratedReport; aiUsed: boolean }> {
  const input = await getGrantInputs();
  const sheet = buildFactSheet(input, grantId, month);
  const aiUsed = wantAi && llmAvailable();
  const report = await generateReport(sheet, aiUsed ? createLlmProvider() : null);
  return { sheet, report, aiUsed };
}

/** Store exactly what was shown: the facts, the text, who wrote it, and the claim-check result. */
export async function saveSnapshot(grantId: string, month: string, wantAi: boolean): Promise<number> {
  const { sheet, report } = await buildGrantReport(grantId, month, wantAi);
  const [row] = await conn()
    .insert(t.reportSnapshots)
    .values({
      grantId,
      month,
      factSheet: { facts: sheet.facts, evidence: sheet.evidence.map((e) => e.asset.recordId), caveats: sheet.caveats },
      narrative: report.narrative,
      provider: report.narrative.provider === "llm" ? `llm:${report.narrative.model ?? "unknown"}` : "template",
      validation: { ok: report.validation.ok, issues: report.validation.issues, fallback: report.fallback?.reason ?? null },
    })
    .returning({ id: t.reportSnapshots.id });
  return row.id;
}

export async function listSnapshots(grantId: string, month: string) {
  return conn()
    .select({ id: t.reportSnapshots.id, provider: t.reportSnapshots.provider, validation: t.reportSnapshots.validation, createdAt: t.reportSnapshots.createdAt })
    .from(t.reportSnapshots)
    .where(and(eq(t.reportSnapshots.grantId, grantId), eq(t.reportSnapshots.month, month)))
    .orderBy(desc(t.reportSnapshots.id))
    .limit(10);
}
