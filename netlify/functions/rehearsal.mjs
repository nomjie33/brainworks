import pg from "pg";
import smtp from "brainworks-smtp";
import { runDrill } from "../../scripts/hosted-drill.mjs";
import { restoreCheck } from "../../scripts/restore-check.mjs";

// Short, date-limited rehearsal. Remove this function after the recovery check.
export const config = { schedule: "0-39 4 31 12 *" };
export default async function rehearsal() {
  if (Date.now() >= Date.parse("2026-12-31T04:40:00Z")) return;
  const { DATABASE_URL, URL: site, BW_DRILL_INBOX, BW_DRILL_GMAIL_PASSWORD } = process.env;
  if (
    site !== "https://brainworks-8tm8.netlify.app" ||
    !DATABASE_URL ||
    !/^ep-bitter-bird-b4[a-z0-9]+-pooler\.[a-z0-9.-]+\.neon\.tech$/.test(
      new URL(DATABASE_URL).hostname,
    )
  )
    throw new Error("Rehearsal target unavailable");
  const db = new pg.Client({ connectionString: DATABASE_URL, connectionTimeoutMillis: 6000 });
  try {
    await db.connect();
    const identity = await db.query("SELECT current_setting('neon.branch_id') AS id");
    if (!identity.rows[0]?.id || identity.rows[0].id === "br-old-dust-b49a5jzj") throw new Error();
    await db.query(
      "CREATE TABLE IF NOT EXISTS bw027_drill.full_restore(id int primary key, report jsonb not null)",
    );
    if (!(await db.query("SELECT 1 FROM bw027_drill.full_restore WHERE id=1")).rowCount) {
      const report = await restoreCheck(db);
      await db.query("INSERT INTO bw027_drill.full_restore VALUES(1,$1) ON CONFLICT DO NOTHING", [
        report,
      ]);
    }
    const send = async (kind, to) => {
      const user = "brainworks.system@gmail.com";
      const transport = smtp.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user, pass: BW_DRILL_GMAIL_PASSWORD.replace(/\s/g, "") },
        connectionTimeout: 5000,
        greetingTimeout: 5000,
        socketTimeout: 8000,
        disableFileAccess: true,
        disableUrlAccess: true,
      });
      const summary =
        kind === "alert"
          ? "Simulated duplicate rejected"
          : "135 synthetic records restored and verified";
      try {
        const result = await transport.sendMail({
          from: user,
          to,
          subject: "[TEST] Brainworks recovery drill · " + summary,
          text:
            "Private hosting rehearsal only. " +
            summary +
            ". No real student or payment was affected. No action is required.",
        });
        return result.accepted.length === 1;
      } catch {
        return false;
      }
    };
    console.info(
      "Private drill",
      await runDrill(db, BW_DRILL_GMAIL_PASSWORD ? send : null, BW_DRILL_INBOX),
    );
  } catch {
    throw new Error("Private rehearsal failed. Check isolated configuration.");
  } finally {
    await db.end();
  }
}
