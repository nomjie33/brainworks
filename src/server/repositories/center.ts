import { getPool } from "./pool";
import type { Pool, PoolClient } from "pg";
import { DEFAULT_SCHEDULING_CONFIG } from "@/domain/config";
import { centerSchema } from "@/schemas/center";
export async function readCenter(db: Pool | PoolClient = getPool()) {
  const { rows } = await db.query("SELECT value FROM settings WHERE key='centerSchedule'");
  return rows.length
    ? { ...DEFAULT_SCHEDULING_CONFIG, ...centerSchema.parse(rows[0].value) }
    : DEFAULT_SCHEDULING_CONFIG;
}
