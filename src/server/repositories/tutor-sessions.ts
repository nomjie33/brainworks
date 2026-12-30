import { getPool } from "./pool";
import { computeCancellationCharge } from "@/domain/hours/cancellation";
import { getSessionStatus } from "@/domain/sessions/status";

export async function weekSessions(
  tutor: string,
  start: Date,
  end: Date,
  includeCancelled: boolean,
) {
  const { rows } = await getPool().query(
    `SELECT x.id,x.enrollment_id AS "enrollmentId",x.starts_at AS "startsAt",x.ends_at AS "endsAt",x.cancelled_at AS "cancelledAt",x.charged_minutes AS "chargedMinutes",x.source,x.lesson,x.delivery_mode AS "deliveryMode",b.name AS branch,concat_ws(' ',s.first_name,s.last_name) AS student
FROM sessions x JOIN enrollments e ON x.enrollment_id=e.id JOIN students s ON e.student_id=s.id
LEFT JOIN branches b ON x.branch_id=b.id
WHERE x.tutor_id=$1 AND e.tutor_id=$1 AND x.starts_at<$3 AND x.ends_at>$2 AND ($4 OR x.cancelled_at IS NULL)
ORDER BY x.starts_at,x.id`,
    [tutor, start, end, includeCancelled],
  );
  const now = new Date();
  return rows.map((row) => ({ ...row, status: getSessionStatus(row, now) }));
}

export async function cancelSession(tutor: string, id: string, reason?: string) {
  const db = await getPool().connect();
  let committed = false;
  try {
    await db.query("BEGIN");
    const {
      rows: [session],
    } = await db.query(
      `SELECT x.starts_at AS "startsAt", x.ends_at AS "endsAt", x.cancelled_at AS "cancelledAt",x.enrollment_id
 FROM sessions x JOIN enrollments e ON e.id=x.enrollment_id
 WHERE x.id=$1 AND e.tutor_id=$2 AND x.tutor_id=$2 AND e.status IN ('ASSIGNED','COMPLETED') FOR UPDATE OF e,x`,
      [id, tutor],
    );
    if (!session) return "NOT_FOUND";
    if (session.cancelledAt) return "ALREADY_CANCELLED";
    const at = new Date();
    const { chargedMinutes, reasonRequired } = computeCancellationCharge(session, at);
    if (reasonRequired && !reason) return "REASON_REQUIRED";
    await db.query(
      `UPDATE sessions SET cancelled_at=$2,cancelled_by_id=$3,cancel_reason=$4,charged_minutes=$5 WHERE id=$1`,
      [id, at, tutor, reason ?? null, chargedMinutes],
    );
    await db.query(
      `UPDATE enrollments SET status='ASSIGNED' WHERE id=$1 AND status='COMPLETED' AND EXISTS (SELECT 1 FROM balances WHERE enrollment_id=$1 AND available_minutes>0)`,
      [session.enrollment_id],
    );
    await db.query(
      `INSERT INTO audit_log(actor_id,action,entity,entity_id,before_data,after_data,created_at) VALUES($1,'CANCEL_SESSION','session',$2,$3,$4,$5)`,
      [
        tutor,
        id,
        { status: getSessionStatus(session, at) },
        { status: "CANCELLED", chargedMinutes, reason: reason ?? null },
        at,
      ],
    );
    await db.query("COMMIT");
    committed = true;
    return { id, chargedMinutes, cancelledAt: at };
  } finally {
    try {
      if (!committed) await db.query("ROLLBACK");
    } finally {
      db.release();
    }
  }
}
