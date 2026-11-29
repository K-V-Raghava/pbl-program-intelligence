"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { ACTION_STATUSES } from "@/domain/actions";
import { setActionStatus } from "./actions-store";
import { getGrantInputs } from "./repository";
import { saveSnapshot } from "./snapshots";

const input = z.object({
  id: z.string().regex(/^\d{4}-\d{2}:[a-z-]+:[\w\s+-]+$/, "invalid action id"),
  status: z.enum(ACTION_STATUSES),
});

/**
 * Server Functions are reachable by direct POST, so inputs are validated here.
 * The demo has no sign-in; production would check the user's role before writing.
 */
export async function updateActionStatus(id: string, status: string): Promise<{ ok: boolean; error?: string }> {
  const parsed = input.safeParse({ id, status });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const ok = await setActionStatus(parsed.data.id, parsed.data.status);
  if (ok) refresh();
  return ok ? { ok } : { ok, error: "Action not found" };
}

/**
 * Save the grant section as currently generated. The server rebuilds it from the data rather than
 * trusting anything sent from the browser.
 */
export async function saveReportVersion(grantId: string, month: string, wantAi: boolean): Promise<{ ok: boolean; id?: number; error?: string }> {
  const input = await getGrantInputs();
  if (!input.grants.some((g) => g.grantId === grantId) || !input.months.includes(month)) return { ok: false, error: "Unknown grant or month" };
  const id = await saveSnapshot(grantId, month, wantAi === true);
  refresh();
  return { ok: true, id };
}
