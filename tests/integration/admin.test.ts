import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { it, beforeAll, afterAll, expect, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { GET as list } from "@/app/api/admin/enrollments/route";
import * as branches from "@/app/api/admin/branches/route";
import { POST } from "@/app/api/admin/enrollments/[id]/confirm-payment/route";
import { GET as settings, PATCH as saveCenter, PUT } from "@/app/api/admin/settings/route";
import { GET as rates, PATCH } from "@/app/api/admin/offerings/route";
import * as tutors from "@/app/api/admin/tutors/route";
import * as categories from "@/app/api/admin/offering-categories/route";
import { POST as createOffering } from "@/app/api/admin/offerings/route";
import { readTutors, readOfferings } from "@/server/repositories/catalog.repository";
import { readOptions } from "@/server/repositories/enrollment-options.repository";
import { planSchedule } from "@/domain";
const schema = "payments_" + randomUUID().replaceAll("-", "");
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: "-c search_path=" + schema,
});
vi.mock("@/server/repositories/pool", () => ({ getPool: () => db }));
let actor: string | undefined;
vi.mock("@/server/services/auth", () => ({ auth: async () => ({ user: { id: actor } }) }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ FLAG_ADMIN_PORTAL: true }) }));
const origin = "https://example.invalid";
it("restricts center changes and publishes validated, audited hours", async () => {
  const center = { timeZone: "Asia/Tokyo", operatingStartMinute: 480, operatingEndMinute: 1080 };
  const update = (fields: object) => saveCenter(req("PATCH", { center: { ...center, ...fields } }));
  actor = "mentor";
  expect((await update({})).status).toBe(403);
  actor = "admin";
  for (const invalid of [
    { timeZone: "bad" },
    { operatingStartMinute: 485 },
    { operatingEndMinute: 480 },
    { operatingEndMinute: 1470 },
  ])
    expect((await update(invalid)).status).toBe(422);
  expect((await update({})).status).toBe(200);
  expect((await (await settings(req())).json()).center).toMatchObject(center);
  const config = (await readOptions()).center;
  expect(config).toMatchObject(center);
  const plan = (startMinute: number) =>
    planSchedule(
      {
        startDate: "2031-05-05",
        purchasedHours: 1,
        cadence: "WEEKLY",
        slots: [{ dayOfWeek: 1, startMinute, endMinute: startMinute + 60 }],
      },
      { config, now: new Date("2031-05-01T00:00:00Z") },
    );
  expect(plan(450).ok).toBe(false);
  expect(plan(1050).ok).toBe(false);
  const accepted = plan(480);
  expect(accepted.ok).toBe(true);
  if (accepted.ok)
    expect(accepted.value.sessions[0].startsAt.toISOString()).toBe("2031-05-04T23:00:00.000Z");
  expect(
    (await db.query("SELECT actor_id FROM audit_log WHERE entity_id='centerSchedule'")).rows,
  ).toEqual([{ actor_id: "admin" }]);
  expect(
    (await update({ timeZone: "Asia/Manila", operatingStartMinute: 360, operatingEndMinute: 1440 }))
      .status,
  ).toBe(200);
  actor = undefined;
});
it("restricts location changes, protects existing capacity and records edits", async () => {
  actor = "mentor";
  const data = { name: "Demo", address: "Test Street", capacity: 2 };
  expect((await branches.POST(req("POST", data))).status).toBe(403);
  actor = "admin";
  expect((await branches.POST(req("POST", { ...data, capacity: 0 }))).status).toBe(422);
  const { id } = await (await branches.POST(req("POST", data))).json();
  expect(id).toBeTruthy();
  await db.query("UPDATE enrollments SET purchased_minutes=240 WHERE id='assigned'");
  await db.query(
    `INSERT INTO sessions(enrollment_id,tutor_id,starts_at,ends_at,lesson,delivery_mode,branch_id,source)
SELECT 'assigned','mentor',now()+interval '1 month'+t,now()+interval '1 month'+t+interval '1 hour','Demo','IN_PERSON',$1,'GENERATED' FROM unnest(ARRAY[interval '0 min',interval '30 min']) AS offsets(t)`,
    [id],
  );
  const update = (fields: object) => branches.PATCH(req("PATCH", { id, ...fields }));
  expect((await update({ capacity: 1 })).status).toBe(409);
  expect(await (await update({ active: false, name: "Closed" })).json()).toMatchObject({
    capacity: 2,
    active: false,
    name: "Closed",
  });
  expect((await (await branches.GET(req())).json()).branches).toContainEqual(
    expect.objectContaining({ id, active: false }),
  );
  expect((await db.query("SELECT id FROM audit_log WHERE entity_id=$1", [id])).rowCount).toBe(2);
  actor = undefined;
});
function req(method = "GET", body?: unknown, path = "") {
  return new Request(origin + "/" + path, {
    method,
    headers: { origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}
const payment = {
  amount: "500.15",
  method: "Transfer",
  reference: "SYNTHETIC",
  paidAt: "2025-06-01T00:00:00Z",
};
const pay = (data = payment) => POST(req("POST", data), { params: Promise.resolve({ id: "new" }) });
beforeAll(async () => {
  vi.stubEnv("AUTH_URL", origin);
  const client = await db.connect();
  try {
    await client.query("CREATE SCHEMA " + schema);
    await migrate(client, true);
    await client.query("UPDATE enrollments SET hourly_rate=400 WHERE id='new'");
  } finally {
    client.release();
  }
}, 20000);
afterAll(async () => {
  vi.unstubAllEnvs();
  try {
    await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await db.end();
  }
});
it.each([
  [undefined, 401],
  ["inactive", 401],
  ["mentor", 403],
] as const)("rejects %s on every action", async (id, status) => {
  actor = id;
  const responses = await Promise.all([
    list(req()),
    settings(req()),
    rates(req()),
    pay(),
    PUT(req("PUT", {})),
    PATCH(req("PATCH", {})),
  ]);
  for (const res of responses) expect(res.status).toBe(status);
});
it("searches by name and reference, and returns an empty list on no match", async () => {
  actor = "admin";
  for (const q of ["Learner", "demo-1", "missing"]) {
    const res = await list(req("GET", undefined, "?status=SUBMITTED&q=" + q));
    expect((await res.json()).enrollments).toHaveLength(q === "missing" ? 0 : 1);
  }
});
it("rejects incorrect amounts, future payments and foreign origins", async () => {
  actor = "admin";
  expect((await pay({ ...payment, amount: "0" })).status).toBe(422);
  expect((await pay({ ...payment, paidAt: "2100-01-01T00:00:00Z" })).status).toBe(422);
  const foreign = req("PUT", { paymentInstructions: "Test" });
  foreign.headers.set("origin", "https://other.invalid");
  expect((await PUT(foreign)).status).toBe(403);
});
it("queues and audits exactly one payment under contention", async () => {
  actor = "admin";
  expect((await Promise.all([pay(), pay()])).map((r) => r.status).sort()).toEqual([200, 409]);
  expect(
    (
      await db.query(
        "SELECT payment_confirmed_by_id,payment_method,payment_amount,status FROM enrollments WHERE id='new'",
      )
    ).rows,
  ).toEqual([
    {
      payment_confirmed_by_id: "admin",
      payment_method: "Transfer",
      payment_amount: "500.15",
      status: "PAYMENT_CONFIRMED",
    },
  ]);
  expect((await db.query("SELECT * FROM email_log")).rows).toHaveLength(1);
  expect((await db.query("SELECT * FROM audit_log WHERE action='payment'")).rows).toHaveLength(1);
});
it("changes the current rate and instructions without rewriting historical rates", async () => {
  actor = "admin";
  expect((await PATCH(req("PATCH", { id: "help", hourlyRate: "501.25" }))).status).toBe(200);
  expect((await PUT(req("PUT", { paymentInstructions: "Synthetic instructions" }))).status).toBe(
    200,
  );
  expect(await (await settings(req())).json()).toMatchObject({
    paymentInstructions: "Synthetic instructions",
  });
  expect((await (await rates(req())).json()).offerings).toContainEqual({
    id: "help",
    name: "Homework help",
    categoryId: "general",
    active: true,
    hourlyRate: "501.25",
  });
  expect(
    (await db.query("SELECT hourly_rate FROM enrollments WHERE id='new'")).rows[0].hourly_rate,
  ).toBe("400.00");
});
it("protects staff roles, removes inactive entries from enrollment and revokes access", async () => {
  actor = "mentor";
  const input = { name: "Demo Teacher", email: "directory@example.invalid" };
  expect((await tutors.POST(req("POST", input))).status).toBe(403);
  actor = "admin";
  expect((await tutors.POST(req("POST", { ...input, role: "ADMIN" }))).status).toBe(422);
  expect((await tutors.PATCH(req("PATCH", { id: "admin", active: false }))).status).toBe(404);
  const { id } = await (await tutors.POST(req("POST", input))).json();
  expect((await tutors.POST(req("POST", input))).status).toBe(409);
  expect(await readTutors()).toContainEqual({ id, name: input.name });
  await db.query(
    "INSERT INTO staff_sessions(digest,staff_id,expires) VALUES('fixture',$1,now()+interval '1 hour')",
    [id],
  );
  await db.query(
    "INSERT INTO login_tokens(identifier,token,staff_id,expires) VALUES($1,'fixture',$2,now()+interval '1 hour')",
    [input.email, id],
  );
  expect((await tutors.PATCH(req("PATCH", { id, active: false }))).status).toBe(200);
  expect((await readTutors()).some((t) => t.id === id)).toBe(false);
  for (const table of ["staff_sessions", "login_tokens"])
    expect((await db.query("SELECT 1 FROM " + table + " WHERE staff_id=$1", [id])).rowCount).toBe(
      0,
    );
  const group = await (await categories.POST(req("POST", { name: "Test group" }))).json();
  const offering = await (
    await createOffering(
      req("POST", { categoryId: group.id, name: "Test subject", hourlyRate: "500" }),
    )
  ).json();
  expect((await readOfferings()).find((c) => c.id === group.id)?.offerings).toEqual([
    { id: offering.id, name: "Test subject" },
  ]);
  expect((await PATCH(req("PATCH", { id: offering.id, active: false }))).status).toBe(200);
  expect((await readOfferings()).some((c) => c.id === group.id)).toBe(false);
  expect((await db.query("SELECT 1 FROM audit_log WHERE entity_id=$1", [id])).rowCount).toBe(2);
});
