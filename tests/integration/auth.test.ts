import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { it, beforeAll, afterAll, expect, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { staffAdapter, allowLogin } from "@/server/repositories/auth.repository";
import { requireRole } from "@/server/services/access.service";
const schema = "auth_" + randomUUID().replaceAll("-", "");
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  options: "-c search_path=" + schema,
});
vi.mock("@/server/repositories/pool", () => ({ getPool: () => db }));
beforeAll(async () => {
  const client = await db.connect();
  try {
    await client.query("CREATE SCHEMA " + schema);
    await migrate(client, true);
  } finally {
    client.release();
  }
}, 20000);
afterAll(async () => {
  try {
    await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await db.end();
  }
});
it("denies unauthenticated, inactive, wrong-role and cross-tutor reads", async () => {
  await db.query(
    "INSERT INTO staff(id,email,name,role) VALUES ('other','other@example.invalid','Another Tutor','TUTOR')",
  );
  expect((await requireRole(undefined, "ADMIN")).status).toBe(401);
  expect((await requireRole("inactive", "TUTOR")).status).toBe(401);
  expect((await requireRole("mentor", "ADMIN")).status).toBe(403);
  expect((await requireRole("admin", "TUTOR")).status).toBe(403);
  expect((await requireRole("other", "TUTOR", "assigned")).status).toBe(404);
  expect((await requireRole("mentor", "TUTOR", "assigned")).status).toBe(200);
});
it("issues single-use links only to active accounts", async () => {
  for (const [identifier, valid] of [
    ["mentor@example.invalid", true],
    ["former@example.invalid", false],
    ["unknown@example.invalid", false],
  ] as const) {
    const record = { identifier, token: randomUUID(), expires: new Date(Date.now() + 60000) };
    await staffAdapter.createVerificationToken(record);
    const results = await Promise.all([
      staffAdapter.useVerificationToken(record),
      staffAdapter.useVerificationToken(record),
    ]);
    expect(results.filter(Boolean)).toHaveLength(valid ? 1 : 0);
  }
  const expired = {
    identifier: "mentor@example.invalid",
    token: randomUUID(),
    expires: new Date(0),
  };
  await staffAdapter.createVerificationToken(expired);
  expect(await staffAdapter.useVerificationToken(expired)).toBeNull();
});
it("invalidates sessions on logout, expiry and deactivation", async () => {
  const session = {
    sessionToken: randomUUID(),
    userId: "mentor",
    expires: new Date(Date.now() + 60000),
  };
  await staffAdapter.createSession(session);
  expect((await staffAdapter.getSessionAndUser(session.sessionToken))?.user.id).toBe("mentor");
  await staffAdapter.deleteSession(session.sessionToken);
  expect(await staffAdapter.getSessionAndUser(session.sessionToken)).toBeNull();
  await staffAdapter.createSession({ ...session, expires: new Date(0) });
  expect(await staffAdapter.getSessionAndUser(session.sessionToken)).toBeNull();
  const token = randomUUID();
  await staffAdapter.createSession({ ...session, sessionToken: token });
  await db.query(
    "UPDATE staff SET active=false WHERE id='mentor'; UPDATE staff SET active=true WHERE id='mentor'",
  );
  expect(await staffAdapter.getSessionAndUser(token)).toBeNull();
});
it("limits by normalized mailbox even when source changes", async () => {
  for (let i = 0; i < 5; i++) expect(await allowLogin("ip" + i, "user@example.invalid")).toBe(true);
  expect(await allowLogin("another", "USER@example.invalid")).toBe(false);
});
