import { Pool } from "pg";
import { getEnv } from "@/lib/env";
import { AsyncLocalStorage } from "node:async_hooks";
export const isolated = new AsyncLocalStorage<Pool>();

let pool: Pool | undefined;

export function getPool(): Pool {
  const temporary = isolated.getStore();
  if (temporary) return temporary;
  pool ??= new Pool({
    connectionString: getEnv().DATABASE_URL,
    max: 1,
    connectionTimeoutMillis: 5_000,
  });
  return pool;
}

/** Closes the connection pool (used by tests so the process can exit). */
export async function endPool(): Promise<void> {
  await pool?.end();
  pool = undefined;
}
