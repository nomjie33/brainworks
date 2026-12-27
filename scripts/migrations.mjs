import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
const dir = new URL("../db/migrations/", import.meta.url);
export async function migrate(client, seed = false) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(730003)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_versions (name text primary key, checksum text not null, applied_at timestamptz default now())",
    );
    for (const name of (await readdir(dir)).filter((n) => /^\d+_.*\.sql$/.test(n)).sort()) {
      const sql = (await readFile(new URL(name, dir), "utf8")).replaceAll("\r\n", "\n");
      const hash = createHash("sha256").update(sql).digest("hex");
      const { rows } = await client.query("SELECT checksum FROM schema_versions WHERE name=$1", [
        name,
      ]);
      if (rows.length) {
        if (rows[0].checksum !== hash) throw Error("Applied migration changed: " + name);
        continue;
      }
      await client.query(sql);
      await client.query("INSERT INTO schema_versions(name,checksum) VALUES ($1,$2)", [name, hash]);
    }
    if (seed) await client.query(await readFile(new URL("../seed.sql", dir), "utf8"));
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}
