import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { beforeAll, afterAll, beforeEach, expect, it, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { POST } from "@/app/api/public/enrollments/route";
const schema = "submission_" + randomUUID().replaceAll("-", "");
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: "-c search_path=" + schema,
});
vi.mock("@/server/repositories/pool", () => ({ getPool: () => db }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ FLAG_PUBLIC_ENROLLMENT: true }) }));
const fake = vi.fn();
const request = (patch = {}) => ({
  firstName: "Test",
  lastName: "Student",
  email: "test@example.invalid",
  phone: "0000000000",
  gradeLevel: "9",
  consent: "yes",
  isMinor: true,
  guardianName: "Demo",
  guardianRelation: "Parent",
  guardianEmail: "parent@example.invalid",
  guardianPhone: "0000000000",
  deliveryMode: "ONLINE",
  offeringIds: ["math", "english"],
  purchasedHours: 1.5,
  startDate: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10),
  cadence: "WEEKLY",
  slots: [{ dayOfWeek: 1, startMinute: 600, endMinute: 660 }],
  submissionKey: randomUUID(),
  token: "test",
  ...patch,
});
const post = (data: unknown) =>
  POST(
    new Request("https://example.invalid/api/public/enrollments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    }),
  );
const count = async () => Number((await db.query("SELECT count(*) FROM students")).rows[0].count);
beforeAll(async () => {
  const c = await db.connect();
  try {
    await c.query("CREATE SCHEMA " + schema);
    await migrate(c, true);
  } finally {
    c.release();
  }
  await db.query("UPDATE offerings SET hourly_rate=500.50 WHERE id='english'");
  for (const name of [
    "TURNSTILE_SECRET",
    "UPSTASH_REDIS_REST_TOKEN",
    "RESEND_API_KEY",
    "EMAIL_FROM",
  ])
    vi.stubEnv(name, "test");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://cache.invalid");
  vi.stubEnv("ENABLE_ENROLLMENT_EMAIL", "true");
  vi.stubGlobal("fetch", fake);
}, 20000);
beforeEach(() => {
  fake
    .mockReset()
    .mockImplementation(async (url: string) =>
      Response.json(
        url.includes("cache.invalid")
          ? { result: 1 }
          : url.includes("turnstile")
            ? { success: true, action: "enroll" }
            : { id: "mock" },
      ),
    );
});
afterAll(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  try {
    await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await db.end();
  }
});
it("saves one immutable request across concurrent retries and sends once per address", async () => {
  const data = request();
  const responses = await Promise.all([post(data), post(data)]);
  expect(responses.map((r) => r.status).sort()).toEqual([200, 201]);
  const [a, b] = await Promise.all(responses.map((r) => r.json()));
  expect(a).toEqual(b);
  expect((await post({ ...data, firstName: "Changed" })).status).toBe(409);
  const result = await db.query(
    `SELECT status,amount_due,purchased_minutes,(SELECT count(*)::int FROM slots WHERE enrollment_id=e.id AND effective_from IS NULL) AS slots,(SELECT count(*)::int FROM enrollment_offerings WHERE enrollment_id=e.id) AS programs FROM enrollments e WHERE reference_code=$1`,
    [a.referenceCode],
  );
  expect(result.rows).toEqual([
    { status: "SUBMITTED", amount_due: "750.75", purchased_minutes: 90, slots: 1, programs: 2 },
  ]);
  const messages = fake.mock.calls
    .filter(([url]) => url.includes("resend"))
    .map(([, init]) => JSON.parse(init.body));
  expect(messages.map((m) => m.to).sort()).toEqual([
    "parent@example.invalid",
    "test@example.invalid",
  ]);
  expect(messages[0].text).toContain(a.referenceCode);
});
it("rejects invalid fields, bots, inactive data and throttled requests without writing", async () => {
  const before = await count();
  const mixed = await post(request({ offeringIds: ["math", "help"] }));
  expect(mixed.status).toBe(422);
  expect(await mixed.json()).toMatchObject({
    error: { code: "MIXED_RATES", fields: { offeringIds: expect.any(Array) } },
  });
  expect((await post(request({ guardianEmail: "" }))).status).toBe(422);
  expect((await post(request({ website: "spam" }))).status).toBe(403);
  expect((await post(request({ preferredTutorId: "inactive" }))).status).toBe(422);
  fake.mockResolvedValueOnce(Response.json({ result: 6 }));
  expect((await post(request())).status).toBe(429);
  expect(await count()).toBe(before);
});
it("rolls back a failure after creating the student", async () => {
  const before = await count();
  await db.query(
    "ALTER TABLE enrollments ADD CONSTRAINT simulate_failure CHECK (submission_key IS NULL) NOT VALID",
  );
  try {
    expect((await post(request())).status).toBe(503);
    expect(await count()).toBe(before);
  } finally {
    await db.query("ALTER TABLE enrollments DROP CONSTRAINT simulate_failure");
  }
});
it("records a delivery outage without losing a valid request", async () => {
  fake
    .mockResolvedValueOnce(Response.json({ result: 1 }))
    .mockResolvedValueOnce(Response.json({ success: true, action: "enroll" }))
    .mockRejectedValueOnce(Error("offline"));
  const res = await post(request({ isMinor: false }));
  expect(res.status).toBe(201);
  const { referenceCode } = await res.json();
  expect(
    (
      await db.query(
        "SELECT last_error FROM email_log JOIN enrollments ON id=enrollment_id WHERE reference_code=$1",
        [referenceCode],
      )
    ).rows,
  ).toEqual([{ last_error: "DELIVERY_FAILED" }]);
});
