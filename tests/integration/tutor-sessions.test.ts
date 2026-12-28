import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { beforeAll, afterAll, afterEach, expect, it, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { auth } from "@/server/services/auth";
import { calendar, cancel } from "@/server/services/tutor-sessions";
const schema = "sessions_" + randomUUID().replaceAll("-", "");
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: "-c search_path=" + schema,
});
vi.mock("@/server/repositories/pool", () => ({ getPool: () => db }));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ FLAG_TUTOR_PORTAL: true }) }));
vi.mock("@/server/services/auth", () => ({ auth: vi.fn() }));
const origin = "https://fixture.invalid";
beforeAll(async () => {
  const c = await db.connect();
  try {
    await c.query("CREATE SCHEMA " + schema);
    await migrate(c, true);
  } finally {
    c.release();
  }
  vi.stubEnv("AUTH_URL", origin);
  await db.query(
    "INSERT INTO staff(id,name,email,role) VALUES('second','Second','second@example.invalid','TUTOR')",
  );
});
afterEach(() => vi.useRealTimers());
afterAll(async () => {
  await db.query("DROP SCHEMA " + schema + " CASCADE");
  await db.end();
  vi.unstubAllEnvs();
});
const as = (id: string) => vi.mocked(auth).mockResolvedValueOnce({ user: { id } } as never);
const start = Date.parse("2030-01-06T16:00:00Z");
async function fixture(id: string, at = start) {
  await db.query(
    `INSERT INTO enrollments(id,reference_code,student_id,delivery_mode,purchased_minutes,cadence,start_date,status,tutor_id,assigned_at)
 VALUES($1,$1,'learner','ONLINE',90,'WEEKLY','2030-01-07','ASSIGNED','mentor',now())`,
    [id],
  );
  await db.query(
    `INSERT INTO sessions(id,enrollment_id,tutor_id,starts_at,ends_at,lesson,delivery_mode,source) VALUES ($1,$1,'mentor',$2,$3,'Sample','ONLINE','GENERATED')`,
    [id, new Date(at), new Date(at + 5400000)],
  );
}
function remove(id: string, user = "mentor", reason?: string) {
  as(user);
  return cancel(
    new Request(origin, {
      method: "DELETE",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ reason }),
    }),
    id,
  );
}
it.each([
  [-1, 0],
  [0, 0],
  [1799, 0],
  [1800, 30],
  [1801, 30],
  [3650, 60],
  [5400, 0],
  [7200, 0],
])("cancels at %i seconds with one atomic charge", async (seconds, charge) => {
  const id = randomUUID();
  await fixture(id);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(start + seconds * 1000);
  expect((await remove(id, "second")).status).toBe(404);
  if (seconds >= 5400) expect((await remove(id)).status).toBe(422);
  expect(
    await (await remove(id, "mentor", seconds >= 5400 ? "Correction" : undefined)).json(),
  ).toMatchObject({ chargedMinutes: charge });
  expect((await remove(id)).status).toBe(409);
  const rows = await db.query(
    `SELECT available_minutes,actor_id,after_data->'chargedMinutes' AS charge FROM balances JOIN audit_log ON entity_id=enrollment_id WHERE enrollment_id=$1`,
    [id],
  );
  expect(rows.rows).toEqual([{ available_minutes: 90 - charge, actor_id: "mentor", charge }]);
  expect((await db.query("SELECT * FROM email_log WHERE enrollment_id=$1", [id])).rowCount).toBe(0);
});
it("starts the Manila week at local midnight and scopes cancelled rows", async () => {
  await fixture("monday");
  await fixture("previous", start - 5400000);
  await fixture("next", start + 7 * 86400000);
  const week = async (user: string, include = false) => {
    as(user);
    return (
      await calendar(new Request(origin + "/?weekStart=2030-01-07&includeCancelled=" + include))
    ).json();
  };
  expect(await week("second", true)).toEqual([]);
  expect(await week("mentor")).toMatchObject([{ id: "monday" }]);
  await remove("monday", "mentor", "Test");
  expect(await week("mentor")).toEqual([]);
  expect(await week("mentor", true)).toContainEqual(
    expect.objectContaining({ id: "monday", status: "CANCELLED" }),
  );
});
