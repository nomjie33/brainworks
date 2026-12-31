import { getPool } from "@/server/repositories/pool";
export const origin = "https://brainworks-8tm8.netlify.app";
export function testRole(email: string) {
  if (email === "administrator@example.invalid") return "ADMIN";
  if (email === "tutor@example.invalid") return "TUTOR";
  return null;
}
function guard() {
  if (
    process.env.URL !== origin ||
    process.env.BRAINWORKS_NETLIFY_TEST !== "true" ||
    !/^ep-bitter-bird-b4[a-z0-9]+-pooler\.[a-z0-9.-]+\.neon\.tech$/.test(
      new URL(process.env.DATABASE_URL ?? "").hostname,
    ) ||
    !process.env.AUTH_SECRET ||
    process.env.AUTH_SECRET.length < 32 ||
    Date.now() > Date.parse("2027-01-01T00:00:00Z")
  )
    throw Error("Drill inactive");
}
export async function prepareLogin() {
  guard();
  const db = getPool();
  const id = (await db.query("SELECT current_setting('neon.branch_id') AS id")).rows[0].id;
  if (!id || id === "br-old-dust-b49a5jzj") throw Error("Wrong branch");
  await db.query(`
    CREATE SCHEMA IF NOT EXISTS bw027_login;
    CREATE TABLE IF NOT EXISTS bw027_login.staff(id text PRIMARY KEY, name text, email text UNIQUE, role text, active boolean DEFAULT true, email_verified timestamptz);
    CREATE TABLE IF NOT EXISTS bw027_login.login_tokens(identifier text, token text PRIMARY KEY, expires timestamptz, staff_id text);
    CREATE TABLE IF NOT EXISTS bw027_login.staff_sessions(digest text PRIMARY KEY, staff_id text, expires timestamptz);
    CREATE TABLE IF NOT EXISTS bw027_login.login_limits(bucket text PRIMARY KEY, hits int, expires timestamptz);
    CREATE TABLE IF NOT EXISTS bw027_login.claims(role text PRIMARY KEY, accepted boolean DEFAULT false);
    INSERT INTO bw027_login.staff(id,name,email,role) VALUES
    ('fixture-admin','Test Admin','administrator@example.invalid','ADMIN'),
    ('fixture-tutor','Test Tutor','tutor@example.invalid','TUTOR') ON CONFLICT DO NOTHING;`);
}
export async function sendLink(identifier: string, link: string) {
  guard();
  const role = testRole(identifier);
  const url = new URL(link);
  if (
    !role ||
    url.origin !== origin ||
    url.pathname !== "/api/auth/callback/resend" ||
    url.searchParams.get("email") !== identifier ||
    url.searchParams.get("callbackUrl") !== origin + "/staff"
  )
    return;
  const { inbox, pass } = JSON.parse(process.env.BW_LOGIN_MAIL ?? "{}");
  if (!/^[a-z0-9.]+@gmail\.com$/.test(inbox) || !/^[a-z]{16}$/.test(pass)) return;
  const db = getPool();
  const claim = await db.query(
    "INSERT INTO bw027_login.claims(role) VALUES($1) ON CONFLICT DO NOTHING",
    [role],
  );
  if (!claim.rowCount) return;
  const { createTransport } = await import("brainworks-smtp");
  const user = "brainworks.system@gmail.com";
  const smtp = createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    auth: { user, pass },
    connectionTimeout: 5000,
    socketTimeout: 10000,
  });
  try {
    const result = await smtp.sendMail({
      from: user,
      to: inbox,
      subject: "[TEST] Brainworks synthetic " + role + " sign-in",
      text:
        "Private staff login test only. This link expires in 15 minutes. No enrollment or payment is involved.\n\n" +
        link,
    });
    if (result.accepted.length === 1)
      await db.query("UPDATE bw027_login.claims SET accepted=true WHERE role=$1", [role]);
  } finally {
    smtp.close();
  }
}
