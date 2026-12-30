import { createHash } from "node:crypto";

const hash = (input) => createHash("sha256").update(input).digest("hex");
const recipientHash = "e610a5076da05b1c3b29415f712e0960a0405ac65722d0a6cfcc5f7605b71e5c";

export async function runDrill(db, send, inbox) {
  await db.query("BEGIN");
  let report;
  try {
    await db.query("SET LOCAL statement_timeout='5s'");
    await db.query("SELECT pg_advisory_xact_lock(270026)");
    await db.query(`
      CREATE SCHEMA IF NOT EXISTS bw027_drill;
      SET LOCAL search_path TO bw027_drill;
      CREATE TABLE IF NOT EXISTS evidence (
        id int PRIMARY KEY, started timestamptz DEFAULT now(), finished timestamptz,
        backup jsonb NOT NULL, checksum text NOT NULL, runs int DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS notices (
        kind text PRIMARY KEY, state text NOT NULL
      );
    `);
    const previous = (await db.query("SELECT * FROM evidence WHERE id=1")).rows[0];
    if (!previous) {
      await db.query(`
        CREATE TABLE source (id int PRIMARY KEY, minutes int NOT NULL, assigned boolean NOT NULL);
        INSERT INTO source SELECT i, 60*(1+i%10), i>100 FROM generate_series(1,135) i
      `);
      const rows = (await db.query("SELECT * FROM source ORDER BY id")).rows;
      const serialized = JSON.stringify(rows);
      await db.query("INSERT INTO evidence(id,backup,checksum) VALUES(1,$1,$2)", [
        serialized,
        hash(serialized),
      ]);
      // An intentional SQL failure tests rollback without modifying any existing record.
      await db.query("SAVEPOINT simulated_fault");
      try {
        await db.query("INSERT INTO source VALUES(1,60,true)");
        throw new Error("Expected duplicate rejection");
      } catch (error) {
        if (error.code !== "23505") throw error;
        await db.query("ROLLBACK TO SAVEPOINT simulated_fault");
      }
      report = "alert";
    } else {
      if (!previous.finished) {
        await db.query("CREATE TABLE restored (LIKE source INCLUDING ALL)");
        await db.query(
          "INSERT INTO restored SELECT * FROM jsonb_populate_recordset(NULL::restored,$1)",
          [JSON.stringify(previous.backup)],
        );
        const rows = (await db.query("SELECT * FROM restored ORDER BY id")).rows;
        if (rows.length !== 135 || hash(JSON.stringify(rows)) !== previous.checksum)
          throw new Error("Recovery comparison failed");
      }
      await db.query(
        "UPDATE evidence SET finished=coalesce(finished,clock_timestamp()),runs=runs+1 WHERE id=1",
      );
      report = "recovered";
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
  if (!send || hash(inbox || "") !== recipientHash) return report;
  // Reserve each notice before SMTP. Never replay an uncertain delivery.
  const claim = await db.query(
    "INSERT INTO bw027_drill.notices VALUES ($1,'reserved') ON CONFLICT DO NOTHING RETURNING kind",
    [report],
  );
  if (!claim.rowCount) return "duplicate suppressed";
  const sent = await send(report, inbox);
  await db.query("UPDATE bw027_drill.notices SET state=$1 WHERE kind=$2", [
    sent ? "accepted" : "unconfirmed",
    report,
  ]);
  if (!sent) throw new Error("Unconfirmed test delivery");
  return report;
}
