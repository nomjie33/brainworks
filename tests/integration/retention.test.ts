import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { expect, it } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { retention } from "../../scripts/retention.mjs";

it("skips open and recent records and redacts closed records once, only on explicit apply", async () => {
  const schema = "retention_" + randomUUID().replaceAll("-", "");
  const db = new Client({
    connectionString: process.env.DATABASE_URL,
    options: "-c search_path=" + schema,
  });
  await db.connect();
  try {
    await db.query("CREATE SCHEMA " + schema);
    await migrate(db, true);
    await db.query(
      "UPDATE enrollments SET submitted_at=now()-interval '4 years',notes='private details'",
    );
    expect(await retention(db)).toBe(0);
    await db.query("UPDATE enrollments SET status='COMPLETED'");
    expect(await retention(db)).toBe(0);
    await db.query(
      "UPDATE sessions SET starts_at=starts_at-interval '3 years',ends_at=ends_at-interval '3 years'",
    );
    await db.query(
      "INSERT INTO email_log(enrollment_id,type,recipient) VALUES('assigned','PAYMENT_CONFIRMED','student@example.invalid')",
    );
    await db.query("UPDATE enrollments SET status='SUBMITTED' WHERE id='new'");
    expect(await retention(db, true)).toBe(0);
    await db.query("UPDATE enrollments SET status='CANCELLED' WHERE id='new'");
    expect(await retention(db)).toBe(1);
    expect((await db.query("SELECT email FROM students")).rows[0].email).toBe(
      "student@example.invalid",
    );
    expect(await retention(db, true)).toBe(1);
    expect(await retention(db, true)).toBe(0);
    expect((await db.query("SELECT email FROM students")).rows[0].email).not.toBe(
      "student@example.invalid",
    );
    expect((await db.query("SELECT recipient FROM email_log")).rows[0].recipient).not.toBe(
      "student@example.invalid",
    );
    expect((await db.query("SELECT * FROM enrollments WHERE notes IS NOT NULL")).rowCount).toBe(0);
    expect((await db.query("SELECT * FROM sessions")).rowCount).toBe(3);
  } finally {
    await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    await db.end();
  }
});
