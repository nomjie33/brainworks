import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { beforeAll, afterAll, it, expect, vi } from "vitest";
import { migrate } from "../../scripts/migrations.mjs";
import { GET as tutors } from "@/app/api/public/tutors/route";
import { GET as offerings } from "@/app/api/public/offerings/route";
const schema = "catalog_" + randomUUID().replaceAll("-", "");
const db = new Client({ connectionString: process.env.DATABASE_URL });
vi.mock("@/server/repositories/pool", () => ({ getPool: () => db }));
beforeAll(async () => {
  await db.connect();
  await db.query("CREATE SCHEMA " + schema);
  await db.query("SET search_path TO " + schema);
  await migrate(db, true);
  await db.query("UPDATE categories SET active=false WHERE id='cet'");
}, 20000);
afterAll(async () => {
  try {
    await db.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await db.end();
  }
});
it("exposes only active tutor names and IDs", async () => {
  const response = await tutors();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ tutors: [{ id: "mentor", name: "Demo Mentor" }] });
});
it("groups choices deterministically and omits rates and inactive records", async () => {
  const response = await offerings();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({
    categories: [
      {
        id: "subjects",
        name: "Subjects",
        offerings: [
          { id: "math", name: "Algebra" },
          { id: "english", name: "English" },
        ],
      },
      { id: "hset", name: "HSET", offerings: [{ id: "high", name: "High school review" }] },
      { id: "general", name: "General", offerings: [{ id: "help", name: "Homework help" }] },
    ],
  });
});
it("reports empty lists and sanitizes database failures", async () => {
  await db.query("BEGIN");
  try {
    await db.query("UPDATE staff SET active=false;UPDATE offerings SET active=false");
    for (const get of [tutors, offerings]) {
      const res = await get();
      expect(res.status).toBe(503);
      expect((await res.json()).error.code).toBe("CATALOG_EMPTY");
    }
  } finally {
    await db.query("ROLLBACK");
  }
  await db.query("SET search_path TO pg_catalog");
  try {
    for (const get of [tutors, offerings]) {
      const res = await get();
      expect(res.status).toBe(503);
      expect(await res.json()).toEqual({
        error: {
          code: "CATALOG_UNAVAILABLE",
          message: "Unable to load choices. Please try again shortly.",
        },
      });
    }
  } finally {
    await db.query("SET search_path TO " + schema);
  }
});
