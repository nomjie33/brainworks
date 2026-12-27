import { Pool } from "pg";
import { getEnv } from "@/lib/env";

let pool: Pool | undefined;

export function getPool(): Pool {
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
