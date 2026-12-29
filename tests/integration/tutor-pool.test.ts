import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { beforeAll, afterAll, expect, it, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { poolRequest } from "@/server/services/tutor.service";
import { releases } from "@/server/services/releases";
import { auth } from "@/server/services/auth";
import { GET as list } from "@/app/api/tutor/students/route";
import { GET as detail } from "@/app/api/tutor/students/[id]/route";

const schema = "pool_" + randomUUID().replaceAll("-", "");
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: "-c search_path=" + schema,
});
vi.mock("@/server/repositories/pool", () => ({ getPool: () => db }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({ FLAG_TUTOR_PORTAL: true, FLAG_ADMIN_PORTAL: true }),
}));
vi.mock("@/server/services/auth", () => ({ auth: vi.fn() }));
beforeAll(async () => {
  const c = await db.connect();
  try {
    await c.query("CREATE SCHEMA " + schema);
    await migrate(c, true);
  } finally {
    c.release();
  }
  vi.stubEnv("AUTH_URL", "https://fixture.invalid");
  await db.query(
    "INSERT INTO staff(id,name,email,role) VALUES('second','Second','second@example.invalid','TUTOR')",
  );
});
afterAll(async () => {
  await db.query("DROP SCHEMA " + schema + " CASCADE");
  await db.end();
  vi.unstubAllEnvs();
});
async function add(id: string, preferred: string | null = null) {
  await db.query(
    `INSERT INTO enrollments(id,reference_code,student_id,delivery_mode,branch_id,purchased_minutes,cadence,start_date,status,preferred_tutor_id,payment_confirmed_at)
 VALUES($1,$1,'learner','IN_PERSON','south',150,'WEEKLY','2030-01-07','PAYMENT_CONFIRMED',$2,now())`,
    [id, preferred],
  );
  await db.query("INSERT INTO enrollment_offerings VALUES ($1,'math')", [id]);
  await db.query(
    "INSERT INTO slots(enrollment_id,day_of_week,start_minute,end_minute) VALUES($1,1,600,660)",
    [id],
  );
}
function request(user: string, id?: string, method = "GET") {
  vi.mocked(auth).mockResolvedValueOnce({ user: { id: user } } as never);
  return poolRequest(
    new Request("https://fixture.invalid/api/tutor/pool", {
      method,
      headers: { origin: "https://fixture.invalid" },
    }),
    id,
  );
}
it("scopes the student ledger and reconciles charges, returned time and completion", async () => {
  const as = (id: string) => vi.mocked(auth).mockResolvedValueOnce({ user: { id } } as never);
  const url = new Request("https://fixture.invalid/api/tutor/students");
  const params = Promise.resolve({ id: "assigned" });
  as("second");
  expect((await detail(url, { params })).status).toBe(404);
  as("second");
  expect((await (await list(url)).json()).some((s: { id: string }) => s.id === "assigned")).toBe(
    false,
  );
  as("mentor");
  const student = await (await detail(url, { params })).json();
  expect(student.ledger).toEqual({
    purchasedMinutes: 150,
    completedMinutes: 60,
    scheduledMinutes: 30,
    lateCancellationMinutes: 30,
    returnedMinutes: 30,
    availableMinutes: 30,
  });
  expect(student.nextSession).toBeTruthy();
  expect(student.sessions).toHaveLength(3);
  await db.query(
    "UPDATE sessions SET starts_at=now()-interval '6 hours',ends_at=now()-interval '5 hours' WHERE id='future'",
  );
  as("mentor");
  const past = await list(new Request(url.url + "?status=completed"));
  expect(await past.json()).toContainEqual(
    expect.objectContaining({ id: "assigned", nextSession: null, status: "completed" }),
  );
});
it("hides contacts, filters by payment and enforces active tutor access", async () => {
  expect(await (await request("mentor")).json()).toEqual({ requestedMe: [], others: [] });
  for (const id of ["new", "assigned"]) expect((await request("second", id)).status).toBe(404);
  await add("first", "mentor");
  await add("other", "second");
  await add("later");
  await db.query(
    "UPDATE enrollments SET payment_confirmed_at=now()+interval '1 hour' WHERE id='later'",
  );
  await add("last");
  await db.query("UPDATE enrollments SET status='CANCELLED' WHERE id='last'");
  expect((await request("admin", "first")).status).toBe(403);
  expect((await request("inactive", "first")).status).toBe(401);
  const cards = await (await request("mentor")).json();
  expect(cards.requestedMe).toMatchObject([{ id: "first", requested: true }]);
  expect(cards.others).toMatchObject([
    { id: "other", preference: "Second" },
    { id: "later", preference: null },
  ]);
  expect(JSON.stringify(cards)).not.toMatch(/email|phone|guardian|@|last_name|notes/);
  expect(await (await request("second", "first")).json()).toMatchObject({
    email: "student@example.invalid",
  });
});
it("assigns once, shortens the final session and rolls back a full branch", async () => {
  await db.query("DELETE FROM enrollment_offerings WHERE enrollment_id IN ('first','other')");
  await db.query("DELETE FROM enrollments WHERE id IN ('first','other')");
  await add("first", "mentor");
  await add("other", "second");
  const results = await Promise.all(["mentor", "second"].map((t) => request(t, "first", "POST")));
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await results.find((r) => r.status === 409)!.json()).error.code).toBe("ALREADY_ASSIGNED");
  expect((await request("mentor", "first")).status).toBe(404);
  expect(
    (
      await db.query(
        "SELECT extract(epoch from ends_at-starts_at)::int/60 AS minutes FROM sessions WHERE enrollment_id='first' ORDER BY starts_at",
      )
    ).rows,
  ).toEqual([{ minutes: 60 }, { minutes: 60 }, { minutes: 30 }]);
  expect((await db.query("SELECT * FROM slots WHERE enrollment_id='first'")).rowCount).toBe(2);
  expect((await (await request("mentor", "other", "POST")).json()).error.code).toBe("BRANCH_FULL");
  expect((await db.query("SELECT status,tutor_id FROM enrollments WHERE id='other'")).rows).toEqual(
    [{ status: "PAYMENT_CONFIRMED", tutor_id: null }],
  );
  expect((await db.query("SELECT * FROM sessions WHERE enrollment_id='other'")).rowCount).toBe(0);
});
it("serializes the final place, allows touching intervals and excludes online bookings", async () => {
  await db.query(
    "INSERT INTO branches(id,name,address,capacity) VALUES ('race','Demo','Sample',2)",
  );
  const book = (id: string) => request("mentor", id, "POST");
  for (const key of ["seat", "left", "right", "adjacent", "online", "closed"]) {
    await add(key);
    await db.query("UPDATE enrollments SET branch_id='race' WHERE id=$1", [key]);
  }
  expect((await book("seat")).status).toBe(200);
  const race = await Promise.all([book("left"), book("right")]);
  expect(race.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await db.query("SELECT id FROM sessions WHERE branch_id='race'")).rowCount).toBe(6);
  await db.query("UPDATE slots SET start_minute=660,end_minute=720 WHERE enrollment_id='adjacent'");
  expect((await book("adjacent")).status).toBe(200);
  await db.query("UPDATE enrollments SET delivery_mode='ONLINE',branch_id=null WHERE id='online'");
  expect((await book("online")).status).toBe(200);
  await db.query("UPDATE branches SET active=false WHERE id='race'");
  await db.query("UPDATE slots SET start_minute=720,end_minute=780 WHERE enrollment_id='closed'");
  expect((await (await book("closed")).json()).error.code).toBe("BRANCH_FULL");
});
it("keeps history and resumes only unspent time on the newest agreed pattern", async () => {
  await add("handover");
  await db.query(
    "UPDATE enrollments SET delivery_mode='ONLINE',branch_id=null WHERE id='handover'",
  );
  expect((await request("mentor", "handover", "POST")).status).toBe(200);
  await db.query(
    "UPDATE sessions SET starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour' WHERE enrollment_id='handover' AND starts_at=(SELECT min(starts_at) FROM sessions WHERE enrollment_id='handover')",
  );
  await db.query(
    "UPDATE sessions SET source='MAKEUP' WHERE enrollment_id='handover' AND starts_at>now()",
  );
  await db.query(
    "INSERT INTO slots(enrollment_id,effective_from,day_of_week,start_minute,end_minute) VALUES('handover','2030-01-14',3,720,780)",
  );
  function act(user: string, mode: "tutor" | "admin" | "cancel" | "release", body: object) {
    vi.mocked(auth).mockResolvedValueOnce({ user: { id: user } } as never);
    return releases(
      new Request("https://fixture.invalid", {
        method: mode === "admin" ? "PATCH" : "POST",
        headers: { origin: "https://fixture.invalid", "content-type": "application/json" },
        body: JSON.stringify(body),
      }),
      mode,
      "handover",
    );
  }
  const ask = () => act("mentor", "tutor", { enrollmentId: "handover", reason: "Schedule change" });
  expect((await act("mentor", "release", { confirm: true })).status).toBe(403);
  expect((await act("admin", "cancel", {})).status).toBe(422);
  const first = await (await ask()).json();
  expect((await ask()).status).toBe(409);
  expect(
    (await act("admin", "admin", { id: first.id, decision: "decline", confirm: true })).status,
  ).toBe(200);
  const next = await (await ask()).json();
  const approve = () => act("admin", "admin", { id: next.id, decision: "approve", confirm: true });
  expect(await (await approve()).json()).toMatchObject({
    status: "PAYMENT_CONFIRMED",
    availableMinutes: 90,
  });
  expect((await approve()).status).toBe(409);
  expect((await request("second", "handover")).status).toBe(200);
  expect((await request("second", "handover", "POST")).status).toBe(200);
  const history = (
    await db.query(
      "SELECT * FROM sessions WHERE enrollment_id='handover' AND tutor_id='mentor' ORDER BY starts_at",
    )
  ).rows;
  expect(history[0].cancelled_at).toBeNull();
  expect(history.slice(1).every((r) => r.cancelled_at && r.charged_minutes === 0)).toBe(true);
  const reassigned = (
    await db.query(
      "SELECT starts_at,ends_at FROM sessions WHERE enrollment_id='handover' AND tutor_id='second' ORDER BY starts_at",
    )
  ).rows;
  expect(reassigned.map((r) => r.starts_at.toISOString())).toEqual([
    "2030-01-16T04:00:00.000Z",
    "2030-01-23T04:00:00.000Z",
  ]);
  expect(reassigned[1].ends_at.toISOString()).toBe("2030-01-23T04:30:00.000Z");
  expect((await act("admin", "cancel", { confirm: true })).status).toBe(200);
  expect((await request("mentor", "handover")).status).toBe(404);
  expect((await db.query("SELECT * FROM audit_log WHERE entity_id='handover'")).rowCount).toBe(5);
});
