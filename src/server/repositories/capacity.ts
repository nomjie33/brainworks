import type { PoolClient } from "pg";
export async function hasCapacity(
  db: PoolClient,
  branchId: string | null,
  starts: Date[],
  ends: Date[],
) {
  if (branchId) {
    const branch = await db.query(
      "SELECT capacity FROM branches WHERE id=$1 AND active FOR UPDATE",
      [branchId],
    );
    if (!branch.rowCount) return false;
    // Half-hour boundaries allow bookings that touch but never overlap.
    const full = await db.query(
      `SELECT 1 FROM unnest($1::timestamptz[],$2::timestamptz[]) AS span(a,b)
 CROSS JOIN LATERAL generate_series(a,b-interval '30 minutes', interval '30 minutes') AS tick(t)
 JOIN sessions s ON s.branch_id=$3 AND s.cancelled_at IS NULL AND s.starts_at<t+interval '30 minutes' AND s.ends_at>t
 GROUP BY t HAVING count(*) >= $4 LIMIT 1`,
      [starts, ends, branchId, branch.rows[0].capacity],
    );
    if (full.rowCount) return false;
  }
  return true;
}
