import { eq, inArray, sql } from "drizzle-orm";
import { createDb } from "@/db/client";
import * as t from "@/db/schema";
import { recommendActions, type ActionDraft, type ActionStatus } from "@/domain/actions";
import type { Month } from "@/domain/types";
import { getGrantInputs } from "./repository";

export interface StoredAction extends ActionDraft {
  status: ActionStatus;
  updatedAt: string;
}

let db: ReturnType<typeof createDb>["db"] | null = null;
const conn = () => (db ??= createDb().db);

/**
 * Generate this month's actions, upsert them (text refreshed from the rules, status untouched),
 * and return them with their saved status.
 */
export async function getActionsForMonth(month: Month): Promise<StoredAction[]> {
  const input = await getGrantInputs();
  const drafts = recommendActions(input, month);
  if (!drafts.length) return [];
  await conn()
    .insert(t.actions)
    .values(
      drafts.map((a) => ({
        id: a.id,
        month: a.month,
        ruleId: a.ruleId,
        title: a.title,
        detail: a.detail,
        ownerRole: a.ownerRole,
        priority: a.priority,
        dueDate: a.dueDate,
        linkedMetric: a.linkedMetric,
        linkedScope: a.scope,
      })),
    )
    .onConflictDoUpdate({
      target: t.actions.id,
      set: {
        title: sql`excluded.title`,
        detail: sql`excluded.detail`,
        ownerRole: sql`excluded.owner_role`,
        priority: sql`excluded.priority`,
        dueDate: sql`excluded.due_date`,
        linkedMetric: sql`excluded.linked_metric`,
        linkedScope: sql`excluded.linked_scope`,
      },
    });
  const rows = await conn()
    .select({ id: t.actions.id, status: t.actions.status, updatedAt: t.actions.updatedAt })
    .from(t.actions)
    .where(inArray(t.actions.id, drafts.map((a) => a.id)));
  const byId = new Map(rows.map((r) => [r.id, r]));
  return drafts.map((a) => ({ ...a, status: byId.get(a.id)?.status ?? "open", updatedAt: byId.get(a.id)?.updatedAt ?? "" }));
}

export async function setActionStatus(id: string, status: ActionStatus): Promise<boolean> {
  const res = await conn()
    .update(t.actions)
    .set({ status, updatedAt: sql`CURRENT_TIMESTAMP` })
    .where(eq(t.actions.id, id))
    .returning({ id: t.actions.id });
  return res.length === 1;
}
