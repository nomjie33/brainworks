import { readFileSync, readdirSync, writeFileSync } from "node:fs";
const files = readdirSync("db/migrations")
  .filter((f) => /^\d+_.*\.sql$/.test(f))
  .sort()
  .map((f) => "db/migrations/" + f);
writeFileSync(
  "src/server/repositories/check-sql.json",
  JSON.stringify([...files, "db/seed.sql"].map((f) => readFileSync(f, "utf8")).join("\n")),
);
