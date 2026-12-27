import { getPool } from "./pool";
export { endPool } from "./pool";
/** Runs `SELECT 1`; resolves true when the database answers. */
export async function pingDatabase(): Promise<boolean> {
  const result = await getPool().query("SELECT 1 AS ok");
  return result.rows[0]?.ok === 1;
}
