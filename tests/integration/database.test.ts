import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { beforeAll, afterAll, it, expect } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
const schema = "test_" + randomUUID().replaceAll("-", "");
const db = new Client({ connectionString: process.env.DATABASE_URL });
beforeAll(async () => {
  await db.connect();
  await db.query("CREATE SCHEMA " + schema);
  await db.query("SET search_path TO " + schema);
  await migrate(db);
  await migrate(db, true);
  await migrate(db, true);
}, 20000);
afterAll(async () => {
  try {
    await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await db.end();
  }
});
it("migrates twice without duplicating records or rounding charges", async () => {
  const { rows } = await db.query(
    "SELECT payment_amount, available_minutes,(SELECT count(*)::int FROM students) AS learners,(SELECT count(*)::int FROM sessions) AS bookings FROM enrollments JOIN balances ON enrollment_id=id WHERE id='assigned'",
  );
  expect(rows).toEqual([
    { payment_amount: "1251.25", available_minutes: 30, learners: 1, bookings: 3 },
  ]);
  expect(
    (
      await db.query(
        "SELECT offering_id FROM enrollment_offerings WHERE enrollment_id='assigned' ORDER BY offering_id",
      )
    ).rows,
  ).toEqual([{ offering_id: "english" }, { offering_id: "math" }]);
});
it.each([
  ["UPDATE branches SET capacity=0", "23514"],
  ["UPDATE students SET is_minor=true", "23514"],
  ["UPDATE enrollments SET branch_id=NULL WHERE id='new'", "23514"],
  ["UPDATE enrollments SET purchased_minutes=95 WHERE id='assigned'", "23514"],
  ["UPDATE enrollments SET purchased_minutes=90 WHERE id='assigned'", "23514"],
  ["UPDATE sessions SET tutor_id='inactive' WHERE id='future'", "23514"],
  ["UPDATE sessions SET ends_at=ends_at+interval '1 hour' WHERE id='future'", "23514"],
  ["UPDATE sessions SET delivery_mode='IN_PERSON' WHERE id='future'", "23514"],
  ["INSERT INTO enrollment_offerings VALUES ('assigned','math')", "23505"],
  [
    "INSERT INTO email_log(enrollment_id,type,recipient) SELECT 'new','ENROLLMENT_RECEIVED','test@example.invalid' FROM generate_series(1,2)",
    "23505",
  ],
])("enforces %s", async (sql, code) => {
  await expect(db.query(sql)).rejects.toMatchObject({ code });
});
it("preserves credit after rejected bookings", async () => {
  expect(
    (await db.query("SELECT available_minutes FROM balances WHERE enrollment_id='assigned'"))
      .rows[0].available_minutes,
  ).toBe(30);
});
