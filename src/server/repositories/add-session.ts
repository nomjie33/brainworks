import { getPool } from "./pool";
import { hasCapacity } from "./capacity";
type Booking = {
  enrollmentId: string;
  date: string;
  startsAt: Date;
  endsAt: Date;
  lesson: string;
  source: "MAKEUP" | "ADDITIONAL";
  deliveryMode: "ONLINE" | "IN_PERSON";
  branchId?: string | null;
};
export async function bookSession(tutor: string, booking: Booking) {
  const db = await getPool().connect();
  let committed = false;
  try {
    await db.query("BEGIN");
    const { enrollmentId: id, startsAt, endsAt, branchId, lesson, source, deliveryMode } = booking;
    const {
      rows: [enrollment],
    } = await db.query(
      "SELECT start_date::text FROM enrollments WHERE id=$1 AND tutor_id=$2 AND status IN ('ASSIGNED','COMPLETED') FOR UPDATE",
      [id, tutor],
    );
    if (!enrollment) return "NOT_FOUND";
    if (startsAt <= new Date() || booking.date < enrollment.start_date) return "INVALID_DATE";
    // Read after acquiring the enrollment lock so a concurrent debit is visible.
    const {
      rows: [balance],
    } = await db.query(
      'SELECT available_minutes AS "availableMinutes" FROM balances WHERE enrollment_id=$1',
      [id],
    );
    const minutes = (endsAt.getTime() - startsAt.getTime()) / 60000;
    if (balance.availableMinutes < minutes) return "INSUFFICIENT_HOURS";
    if (
      (
        await db.query(
          "SELECT 1 FROM sessions WHERE enrollment_id=$1 AND cancelled_at IS NULL AND starts_at<$3 AND ends_at>$2 LIMIT 1",
          [id, startsAt, endsAt],
        )
      ).rowCount
    )
      return "CONFLICT";
    if (!(await hasCapacity(db, branchId ?? null, [startsAt], [endsAt]))) return "BRANCH_FULL";
    const {
      rows: [session],
    } = await db.query(
      `INSERT INTO sessions(enrollment_id,tutor_id,starts_at,ends_at,lesson,delivery_mode,branch_id,source,created_by_id)
VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$2) RETURNING id`,
      [id, tutor, startsAt, endsAt, lesson, deliveryMode, branchId, source],
    );
    const after = {
      ...booking,
      id: session.id,
      availableMinutes: balance.availableMinutes - minutes,
    };
    await db.query(
      "INSERT INTO audit_log(actor_id,action,entity,entity_id,before_data,after_data) VALUES($1,'ADD_SESSION','session',$2,$3,$4)",
      [tutor, session.id, balance, after],
    );
    await db.query("COMMIT");
    committed = true;
    return { id: session.id, availableMinutes: after.availableMinutes };
  } finally {
    try {
      if (!committed) await db.query("ROLLBACK");
    } finally {
      db.release();
    }
  }
}
