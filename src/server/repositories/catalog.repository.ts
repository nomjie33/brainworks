import { getPool } from "./pool";
import type { PoolClient } from "pg";
type Reader = Pick<PoolClient, "query">;
export async function readTutors(db: Reader = getPool()) {
  return (
    await db.query<{ id: string; name: string }>(
      "SELECT id,name FROM staff WHERE role='TUTOR' AND active ORDER BY name,id",
    )
  ).rows;
}
export async function readOfferings(db: Reader = getPool()) {
  return (
    await db.query<{ id: string; name: string; offerings: { id: string; name: string }[] }>(`
 SELECT c.id,c.name,json_agg(json_build_object('id',o.id,'name',o.name) ORDER BY o.sort_order,o.name,o.id) AS offerings
 FROM categories c JOIN offerings o ON o.category_id=c.id
 WHERE c.active AND o.active GROUP BY c.id ORDER BY c.sort_order,c.name,c.id`)
  ).rows;
}
