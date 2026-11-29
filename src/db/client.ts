import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import * as schema from "./schema";

/**
 * Local default is a SQLite file. Point DATABASE_URL at a Turso/libSQL URL (with DATABASE_AUTH_TOKEN)
 * for the hosted demo; the same driver and queries work for both.
 */
export const DATABASE_URL = process.env.DATABASE_URL ?? "file:./data/pbl.db";

export function createDb(url = DATABASE_URL, authToken = process.env.DATABASE_AUTH_TOKEN) {
  const client = createClient({ url, authToken });
  return { db: drizzle(client, { schema }), client };
}

export type Db = ReturnType<typeof createDb>["db"];
