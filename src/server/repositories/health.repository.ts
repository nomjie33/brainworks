import { getPool } from "./pool";
export { endPool } from "./pool";
export async function pingDatabase(): Promise<boolean> {
  if (process.env.STAGING_REVISION && process.env.STAGING_REVISION !== "local") {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (
      url.username !== "bw_qc_stage" ||
      url.hostname !== "ep-falling-pond-b4fhc5uc-pooler.c-6.us-east-2.aws.neon.tech" ||
      url.searchParams.get("sslmode") !== "verify-full"
    )
      return false;
    const result = await getPool().query(`
      SELECT current_user = 'bw_qc_stage' AND current_database() = 'neondb'
        AND current_setting('neon.branch_id', true) = 'br-old-dust-b49a5jzj'
        AND NOT has_table_privilege('staff', 'INSERT,UPDATE,DELETE')
        AND NOT has_column_privilege('staff', 'email', 'SELECT')
        AND EXISTS (SELECT capacity FROM branches WHERE active AND capacity = 50)
        AND EXISTS (SELECT hourly_rate FROM offerings WHERE active AND hourly_rate > 0)
        AND EXISTS (SELECT role FROM staff WHERE active)
        AND EXISTS (SELECT checksum FROM schema_versions)
        AS ready`);
    return result.rows[0]?.ready === true;
  }
  const result = await getPool().query("SELECT 1 AS ok");
  return result.rows[0]?.ok === 1;
}
