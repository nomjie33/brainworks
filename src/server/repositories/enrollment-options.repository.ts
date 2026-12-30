import { readCenter } from "./center";
import { getPool } from "./pool";
export async function readOptions() {
  const db = getPool();
  const branches = await db.query<{ id: string; name: string; address: string }>(
    "SELECT id,name,address FROM branches WHERE active ORDER BY name,id",
  );
  const rates = await db.query<{ id: string; cents: number }>(
    `SELECT o.id,(o.hourly_rate*100)::integer AS cents FROM offerings o JOIN categories c ON c.id=o.category_id WHERE o.active AND c.active AND o.hourly_rate IS NOT NULL`,
  );
  const instructions = await db.query<{ value: unknown }>(
    "SELECT value FROM settings WHERE key='paymentInstructions'",
  );
  const text = instructions.rows[0]?.value;
  return {
    center: await readCenter(db),
    branches: branches.rows,
    rates: Object.fromEntries(rates.rows.map((r) => [r.id, r.cents])),
    instructions: typeof text === "string" ? text : "",
  };
}
