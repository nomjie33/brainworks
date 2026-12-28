import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { it, beforeAll, afterAll, expect, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { dispatchPaymentReceipts } from "@/server/services/payment-email.service";
import { POST } from "@/app/api/admin/enrollments/[id]/confirm-payment/route";
const schema = "receipt_" + randomUUID().replaceAll("-", "");
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: "-c search_path=" + schema,
});
vi.mock("@/server/repositories/pool", () => ({ getPool: () => db }));
vi.mock("@/server/services/auth", () => ({ auth: async () => ({ user: { id: "admin" } }) }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ FLAG_ADMIN_PORTAL: true }) }));
const send = vi.fn();
beforeAll(async () => {
  const c = await db.connect();
  try {
    await c.query("CREATE SCHEMA " + schema);
    await migrate(c, true);
    await c.query(
      "UPDATE students SET is_minor=true,guardian_name='Sample',guardian_relation='Parent',guardian_email='parent@example.invalid',guardian_phone='0000000000'",
    );
  } finally {
    c.release();
  }
  vi.stubEnv("AUTH_URL", "https://example.invalid");
  vi.stubEnv("RESEND_API_KEY", "mock");
  vi.stubEnv("EMAIL_FROM", "center@example.invalid");
  vi.stubEnv("ENABLE_PAYMENT_EMAIL", "true");
  vi.stubGlobal("fetch", send);
}, 20000);
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  try {
    await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await db.end();
  }
});
const pay = () =>
  POST(
    new Request("https://example.invalid/", {
      method: "POST",
      headers: { origin: "https://example.invalid", "content-type": "application/json" },
      body: JSON.stringify({
        amount: "245.25",
        method: "transfer",
        reference: "test",
        paidAt: "2025-01-01T16:00:00Z",
      }),
    }),
    { params: Promise.resolve({ id: "new" }) },
  );
it("sends only after commit, retries only the failed address and ignores duplicate payments", async () => {
  send
    .mockRejectedValueOnce(Error("offline"))
    .mockImplementation(async () => Response.json({ id: "mock" }));
  await dispatchPaymentReceipts("new");
  expect(send).not.toHaveBeenCalled();
  expect((await pay()).status).toBe(200);
  expect(send).toHaveBeenCalledTimes(2);
  expect((await pay()).status).toBe(409);
  expect(send).toHaveBeenCalledTimes(2);
  expect((await db.query("SELECT * FROM email_log WHERE last_error IS NOT NULL")).rowCount).toBe(1);
  await Promise.all([dispatchPaymentReceipts("new"), dispatchPaymentReceipts("new")]);
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[0][1].headers["Idempotency-Key"]).toBe(
    send.mock.calls[2][1].headers["Idempotency-Key"],
  );
  const messages = send.mock.calls.map(([, init]) => JSON.parse(init.body));
  expect(
    messages
      .slice(0, 2)
      .map((m) => m.to)
      .sort(),
  ).toEqual(["parent@example.invalid", "student@example.invalid"]);
  expect(messages[0].text).toContain("245.25");
  expect(messages[0].text).toContain("2025-01-02");
  expect((await db.query("SELECT * FROM email_log WHERE sent_at IS NOT NULL")).rowCount).toBe(2);
});
