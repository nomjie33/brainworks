import { Client } from "pg";
import { migrate } from "./migrations.mjs";
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw Error("Set DATABASE_URL explicitly");
const seed = process.argv.includes("--seed");
if (
  seed &&
  (process.env.VERCEL_ENV === "production" ||
    process.env.NODE_ENV === "production" ||
    (!["localhost", "127.0.0.1"].includes(new URL(connectionString).hostname) &&
      process.env.ISOLATED_PREVIEW_HOST !== new URL(connectionString).hostname))
)
  throw Error("Only seed local or explicitly verified isolated preview databases");
const db = new Client({ connectionString });
await db.connect();
try {
  await migrate(db, seed);
} finally {
  await db.end();
}
