import { getPool } from "./pool";

export async function releaseList(tutor: string | null) {
  return (
    await getPool().query(
      `SELECT r.id,r.enrollment_id AS "enrollmentId",r.reason,r.status,r.created_at AS "createdAt",e.reference_code AS reference,t.name AS tutor
FROM release_requests r JOIN enrollments e ON e.id=r.enrollment_id JOIN staff t ON t.id=r.tutor_id
WHERE ($1::text IS NULL OR r.tutor_id=$1) ORDER BY (r.status='PENDING') DESC,r.created_at DESC`,
      [tutor],
    )
  ).rows;
}
export type Action = "request" | "approve" | "decline" | "release" | "cancel";
export async function transition(actor: string, action: Action, id: string, reason?: string) {
  const db = await getPool().connect();
  let success = false;
  try {
    await db.query("BEGIN");
    const role = action === "request" ? "TUTOR" : "ADMIN";
    if (
      !(
        await db.query("SELECT 1 FROM staff WHERE id=$1 AND active AND role=$2 FOR SHARE", [
          actor,
          role,
        ])
      ).rowCount
    )
      return null;
    const decision = action === "approve" || action === "decline";
    const {
      rows: [e],
    } = await db.query(
      `SELECT id,status,tutor_id FROM enrollments WHERE id=${decision ? "(SELECT enrollment_id FROM release_requests WHERE id=$1)" : "$1"} FOR UPDATE`,
      [id],
    );
    if (!e || (action === "request" && e.tutor_id !== actor)) return null;
    if (
      action === "cancel"
        ? !["SUBMITTED", "PAYMENT_CONFIRMED", "ASSIGNED"].includes(e.status)
        : e.status !== "ASSIGNED"
    )
      return "CONFLICT";
    const {
      rows: [pending],
    } = await db.query(
      "SELECT id,tutor_id FROM release_requests WHERE enrollment_id=$1 AND status='PENDING' FOR UPDATE",
      [e.id],
    );
    if (decision && (pending?.id !== id || pending.tutor_id !== e.tutor_id)) return "CONFLICT";
    let result;
    if (action === "request") {
      if (pending) return "CONFLICT";
      const {
        rows: [r],
      } = await db.query(
        "INSERT INTO release_requests(enrollment_id,tutor_id,reason) VALUES($1,$2,$3) RETURNING id,status",
        [id, actor, reason],
      );
      result = r;
    } else {
      if (pending)
        await db.query(
          "UPDATE release_requests SET status=$2,decided_at=now(),decided_by_id=$3 WHERE id=$1",
          [
            pending.id,
            action === "decline" || action === "cancel" ? "DECLINED" : "APPROVED",
            actor,
          ],
        );
      if (action === "decline") result = { id, status: "DECLINED" };
      else {
        const cancelled = await db.query(
          `UPDATE sessions SET cancelled_at=now(),cancelled_by_id=$2,cancel_reason=$3,charged_minutes=0
WHERE enrollment_id=$1 AND starts_at>now() AND cancelled_at IS NULL RETURNING id`,
          [e.id, actor, action === "cancel" ? "Enrollment cancelled" : "Tutor released"],
        );
        const {
          rows: [balance],
        } = await db.query("SELECT available_minutes FROM balances WHERE enrollment_id=$1", [e.id]);
        if (action !== "cancel" && balance.available_minutes <= 0) return "NO_HOURS";
        const status = action === "cancel" ? "CANCELLED" : "PAYMENT_CONFIRMED";
        await db.query(
          `UPDATE enrollments SET status=$2,tutor_id=NULL,assigned_at=NULL WHERE id=$1`,
          [e.id, status],
        );
        result = {
          id: e.id,
          status,
          requestId: pending?.id,
          cancelled: cancelled.rows.map((s) => s.id),
          availableMinutes: balance.available_minutes,
        };
      }
    }
    await db.query(
      "INSERT INTO audit_log(actor_id,action,entity,entity_id,before_data,after_data) VALUES($1,$2,'enrollment',$3,$4,$5)",
      [actor, "ENROLLMENT_" + action.toUpperCase(), e.id, { ...e, pendingId: pending?.id }, result],
    );
    await db.query("COMMIT");
    success = true;
    return result;
  } finally {
    try {
      if (!success) await db.query("ROLLBACK");
    } finally {
      db.release();
    }
  }
}
