import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { beforeAll, afterAll, afterEach, expect, it, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { auth } from "@/server/services/auth";
import { calendar, cancel } from "@/server/services/tutor-sessions";
import { editSchedule } from "@/server/services/edit-schedule";
import { addSession } from "@/server/services/add-session";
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
it("regenerates from Manila midnight, retaining history, manual lessons and requested slots", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const boundary = Date.parse("2030-02-03T16:00Z");
  vi.setSystemTime(boundary - 86400000);
  await fixture("edit", boundary);
  await db.query("UPDATE enrollments SET purchased_minutes=150 WHERE id='edit'");
  await db.query("INSERT INTO enrollment_offerings VALUES ('edit','math')");
  await db.query(
    "INSERT INTO slots(enrollment_id,day_of_week,start_minute,end_minute) VALUES('edit',2,600,660)",
  );
  await db.query(`INSERT INTO sessions(id,enrollment_id,tutor_id,starts_at,ends_at,lesson,delivery_mode,source)
SELECT id,'edit','mentor',a,a+interval '30 min','Sample','ONLINE',source FROM (VALUES ('prior','2030-02-01T09:00Z'::timestamptz,'GENERATED'),('manual','2030-02-04T01:00Z'::timestamptz,'MAKEUP')) f(id,a,source)`);
  const save = (startMinute: number, endMinute: number, user = "mentor") => {
    as(user);
    return editSchedule(
      new Request(origin, {
        method: "PUT",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({
          effectiveFrom: "2030-02-04",
          cadence: "BIWEEKLY",
          slots: [{ dayOfWeek: 1, startMinute, endMinute }],
        }),
      }),
      "edit",
    );
  };
  expect((await save(600, 660, "second")).status).toBe(404);
  expect((await (await save(600, 720)).json()).error.code).toBe("INSUFFICIENT_HOURS");
  expect((await save(540, 600)).status).toBe(409);
  expect((await db.query("SELECT id FROM sessions WHERE id='edit'")).rowCount).toBe(1);
  const res = await save(600, 660);
  expect(await res.json()).toMatchObject({
    ledger: { availableMinutes: 0, completedMinutes: 30, scheduledMinutes: 120 },
  });
  const rows = (
    await db.query(
      "SELECT id,starts_at,ends_at FROM sessions WHERE enrollment_id='edit' ORDER BY starts_at",
    )
  ).rows;
  expect(rows.map((s) => s.id).slice(0, 2)).toEqual(["prior", "manual"]);
  expect(rows.slice(2).map((s) => s.starts_at.toISOString())).toEqual([
    "2030-02-04T02:00:00.000Z",
    "2030-02-18T02:00:00.000Z",
  ]);
  expect(rows[3].ends_at.toISOString()).toBe("2030-02-18T02:30:00.000Z");
  expect(
    (
      await db.query(
        "SELECT day_of_week FROM slots WHERE enrollment_id='edit' AND effective_from IS NULL",
      )
    ).rows,
  ).toEqual([{ day_of_week: 2 }]);
  expect((await db.query("SELECT * FROM audit_log WHERE entity_id='edit'")).rows).toMatchObject([
    {
      actor_id: "mentor",
      created_at: expect.any(Date),
      before_data: { cadence: "WEEKLY" },
      after_data: { cadence: "BIWEEKLY" },
    },
  ]);
});
it("serializes makeups by balance and location, without partial writes", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(start - 86400000);
  for (const id of ["alpha", "beta", "gamma"]) {
    await fixture(id, Date.parse("2030-02-10T00:00Z"));
    await db.query("UPDATE enrollments SET purchased_minutes=210 WHERE id=$1", [id]);
  }
  const book = (enrollmentId: string, extra: object = {}, actor = "mentor") => {
    as(actor);
    return addSession(
      new Request(origin, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify({
          enrollmentId,
          date: "2030-02-12",
          startTime: "09:00",
          endTime: "10:00",
          source: "MAKEUP",
          deliveryMode: "ONLINE",
          lesson: "Demo",
          ...extra,
        }),
      }),
    );
  };
  expect((await book("alpha", {}, "second")).status).toBe(404);
  for (const invalid of [
    { startTime: "08:15" },
    { startTime: "05:30", endTime: "06:30" },
    { startTime: "10:00" },
    { branchId: "south" },
    { deliveryMode: "IN_PERSON" },
    { source: "GENERATED" },
    { date: "2029-01-01" },
  ]) {
    expect((await book("alpha", invalid)).status).toBe(422);
  }
  const room = { branchId: "south", deliveryMode: "IN_PERSON" };
  expect((await book("alpha", { ...room, branchId: "missing" })).status).toBe(409);
  const race = await Promise.all([book("alpha", room), book("beta", room)]);
  expect(race.map((r) => r.status).sort()).toEqual([201, 409]);
  const winner = race[0].status === 201 ? "alpha" : "beta";
  expect((await book(winner)).status).toBe(409);
  const debit = await Promise.all([
    book(winner, { startTime: "10:00", endTime: "11:00" }),
    book(winner, { startTime: "12:00", endTime: "13:00", source: "ADDITIONAL" }),
  ]);
  expect(debit.map((r) => r.status).sort()).toEqual([201, 422]);
  expect((await debit.find((r) => r.status === 422)!.json()).error.code).toBe("INSUFFICIENT_HOURS");
  expect(
    (await db.query("SELECT available_minutes FROM balances WHERE enrollment_id=$1", [winner]))
      .rows[0].available_minutes,
  ).toBe(0);
  expect(
    (await db.query("SELECT * FROM audit_log WHERE action='ADD_SESSION' AND actor_id='mentor'"))
      .rowCount,
  ).toBe(2);
  expect(
    (
      await db.query(
        "SELECT * FROM sessions WHERE source!='GENERATED' AND enrollment_id IN ('alpha','beta')",
      )
    ).rowCount,
  ).toBe(2);
});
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
