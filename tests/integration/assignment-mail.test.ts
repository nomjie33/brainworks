import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, it, expect, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { GET } from "@/app/api/cron/assignment-emails/route";
const schema = "assign_" + randomUUID().replaceAll("-", "");
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: "-c search_path=" + schema,
});
vi.mock("@/server/repositories/pool", () => ({ getPool: () => db }));
const send = vi.fn();
const run = (key = "fixture") =>
  GET(
    new Request("https://fixture.invalid/api/cron/assignment-emails", {
      headers: { Authorization: "Bearer " + key },
    }),
  );
const due = Date.parse("2031-05-04T01:00:00Z");
beforeAll(async () => {
  const c = await db.connect();
  try {
    await c.query("CREATE SCHEMA " + schema);
    await migrate(c, true);
  } finally {
    c.release();
  }
  await db.query(
    "UPDATE enrollments SET payment_confirmed_at='2031-05-01T01:00Z',status='PAYMENT_CONFIRMED' WHERE id='new'",
  );
  await db.query(
    "UPDATE enrollments SET payment_confirmed_at='2031-05-01T01:00Z',assigned_at='2031-05-02T01:00Z' WHERE id='assigned'",
  );
  await db.query(
    "UPDATE sessions SET starts_at='2031-05-05T02:00Z',ends_at='2031-05-05T02:30Z' WHERE id='future'",
  );
  await db.query(
    "UPDATE students SET is_minor=true,guardian_name='Demo',guardian_relation='Parent',guardian_email='parent@example.invalid',guardian_phone='0000000000'",
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.stubEnv("AUTH_URL", "https://fixture.invalid");
  vi.stubEnv("CRON_SECRET", "fixture");
  vi.stubEnv("ENABLE_ASSIGNMENT_EMAIL", "true");
  vi.stubEnv("MAIL_PROVIDER", "resend");
  vi.stubEnv("RESEND_API_KEY", "fixture");
  vi.stubEnv("EMAIL_FROM", "sender@example.invalid");
  vi.stubEnv("VERCEL_ENV", "test");
  vi.stubGlobal("fetch", send);
  send.mockImplementation(async () => Response.json({ id: "test" }));
}, 20000);
afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  try {
    await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await db.end();
  }
});
it("rejects unauthorized runs, sends only at day three, and handles assignment on day five", async () => {
  vi.setSystemTime(due - 1);
  expect((await run("wrong")).status).toBe(401);
  vi.stubEnv("CRON_SECRET", "");
  expect((await run("")).status).toBe(401);
  vi.stubEnv("CRON_SECRET", "fixture");
  expect(await (await run()).json()).toEqual({ sent: 0, failed: 0 });
  vi.setSystemTime(due);
  const responses = await Promise.all([run(), run()]);
  expect(responses.map((r) => r.status)).toEqual([200, 200]);
  expect(send).toHaveBeenCalledTimes(3);
  const messages = send.mock.calls.map(([, opts]) => JSON.parse(opts.body));
  expect(messages.find((m) => m.to === "admin@example.invalid").text).toContain("/admin?q=DEMO-1");
  for (const to of ["student@example.invalid", "parent@example.invalid"]) {
    const text = messages.find((m) => m.to === to).text;
    expect(text).toContain("Demo Mentor");
    expect(text).toContain("2031-05-05 10:00");
    expect(text).not.toContain("mentor@example.invalid");
  }
  expect(await (await run()).json()).toEqual({ sent: 0, failed: 0 });
  vi.setSystemTime(due + 2 * 86400000);
  await db.query(
    "UPDATE enrollments SET status='ASSIGNED',tutor_id='mentor',assigned_at=$1 WHERE id='new'",
    [new Date()],
  );
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("PREVIEW_TEST_INBOX", "parent@example.invalid");
  expect(await (await run()).json()).toEqual({ sent: 1, failed: 0 });
  expect(JSON.parse(send.mock.calls[3][1].body).to).toBe("parent@example.invalid");
  vi.stubEnv("VERCEL_ENV", "test");
  send.mockRejectedValue(Error("offline"));
  for (let i = 0; i < 5; i++) {
    vi.setSystemTime(due + 2 * 86400000 + i * 3600000);
    expect(await (await run()).json()).toEqual({ sent: 0, failed: 1 });
    expect(await (await run()).json()).toEqual({ sent: 0, failed: 0 });
  }
  vi.setSystemTime(due + 3 * 86400000);
  expect(await (await run()).json()).toEqual({ sent: 0, failed: 0 });
  expect(
    (
      await db.query(
        "SELECT recipient,attempts FROM email_log WHERE last_error='RETRIES_EXHAUSTED'",
      )
    ).rows,
  ).toEqual([{ recipient: "student@example.invalid", attempts: 5 }]);
});
