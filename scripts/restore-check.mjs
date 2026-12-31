import { createHash, randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";

const tables =
  "schema_versions staff categories offerings branches students enrollments enrollment_offerings slots sessions release_requests email_log audit_log settings login_tokens staff_sessions login_limits".split(
    " ",
  );
const digest = (data) => createHash("sha256").update(data).digest("hex");
const dumpSql =
  "SELECT jsonb_build_object(" +
  [...tables, "balances"]
    .map(
      (table) =>
        `'${table}',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t)::text),'[]'::jsonb) FROM ${table} t)`,
    )
    .join(",") +
  ")::text AS snapshot";

export async function restoreCheck(db) {
  const files = (await readdir("db/migrations")).filter((n) => /^\d+_.*\.sql$/.test(n)).sort();
  const sql = await Promise.all(
    files.map(async (f) => (await readFile("db/migrations/" + f, "utf8")).replaceAll("\r\n", "\n")),
  );
  const seed = await readFile("db/seed.sql", "utf8");
  const started = Date.now();
  const create = async () => {
    const schema = "drill_" + randomUUID().replaceAll("-", "");
    await db.query(`CREATE SCHEMA ${schema};SET LOCAL search_path TO ${schema};
    CREATE TABLE schema_versions(name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz DEFAULT now());
    ${sql.join("\n")}`);
  };
  await db.query("BEGIN");
  try {
    await db.query("SET LOCAL statement_timeout='6s'");
    await create();
    await db.query(
      "INSERT INTO schema_versions(name,checksum) SELECT * FROM unnest($1::text[],$2::text[])",
      [files, sql.map(digest)],
    );
    await db.query(seed);
    const snapshot = (await db.query(dumpSql)).rows[0].snapshot;
    const data = JSON.parse(snapshot);
    if (
      !data.sessions.length ||
      !data.balances.length ||
      data.schema_versions.length !== files.length
    )
      throw Error("Missing synthetic fixture");
    await create();
    for (const t of tables) {
      if (data[t].length)
        await db.query(
          `INSERT INTO ${t} OVERRIDING SYSTEM VALUE SELECT * FROM jsonb_populate_recordset(NULL::${t},$1)`,
          [JSON.stringify(data[t])],
        );
    }
    const restored = (await db.query(dumpSql)).rows[0].snapshot;
    if (digest(restored) !== digest(snapshot)) throw Error("Restore mismatch");
    return {
      tables: tables.length,
      rows: tables.reduce((n, t) => n + data[t].length, 0),
      balances: data.balances.length,
      elapsed: Date.now() - started,
    };
  } finally {
    await db.query("ROLLBACK");
  }
}
