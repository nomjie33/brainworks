import { getPool } from "./pool";
import { generateSessions } from "@/domain/schedule/generate";
import { parseLocalDate } from "@/domain/time/zoned";
import type { WeeklySlot } from "@/domain/schedule/types";

const eligible = "e.status='PAYMENT_CONFIRMED' AND e.tutor_id IS NULL";
export async function assignedNames(tutor: string) {
  return (
    await getPool().query<{ id: string; name: string }>(
      `SELECT e.id,concat_ws(' ',s.first_name,s.last_name) AS name
 FROM enrollments e JOIN students s ON e.student_id=s.id WHERE e.status='ASSIGNED' AND e.tutor_id=$1 ORDER BY name,e.id`,
      [tutor],
    )
  ).rows;
}
const slots = `(SELECT json_agg(json_build_object('dayOfWeek',day_of_week,'startMinute',start_minute,'endMinute',end_minute) ORDER BY day_of_week,start_minute) FROM slots WHERE enrollment_id=e.id AND effective_from IS NULL)`;
const programs = `(SELECT string_agg(o.name,', ' ORDER BY o.name) FROM enrollment_offerings eo JOIN offerings o ON eo.offering_id=o.id WHERE eo.enrollment_id=e.id)`;
export async function readPool(tutor: string, id?: string) {
  const contact = id
    ? ",s.last_name,s.email,s.phone,s.guardian_name,s.guardian_email,s.guardian_phone,e.notes"
    : "";
  const { rows } = await getPool().query(
    `SELECT e.id,s.first_name,s.grade_level,e.delivery_mode,b.name AS branch,e.purchased_minutes,e.cadence,e.start_date::text,
 p.name AS preference,coalesce(e.preferred_tutor_id=$1,false) AS requested,
 ${slots} AS slots,${programs} AS programs ${contact}
 FROM enrollments e JOIN students s ON e.student_id=s.id
 LEFT JOIN branches b ON b.id=e.branch_id LEFT JOIN staff p ON p.id=e.preferred_tutor_id
 WHERE ${eligible} AND ($2::text IS NULL OR e.id=$2)
 ORDER BY e.payment_confirmed_at,e.id`,
    [tutor, id ?? null],
  );
  return id
    ? (rows[0] ?? null)
    : { requestedMe: rows.filter((r) => r.requested), others: rows.filter((r) => !r.requested) };
}

export async function claimStudent(tutor: string, id: string) {
  const db = await getPool().connect();
  let committed = false;
  try {
    await db.query("BEGIN");
    const active = await db.query(
      "SELECT 1 FROM staff WHERE id=$1 AND active AND role='TUTOR' FOR SHARE",
      [tutor],
    );
    if (!active.rowCount) return "DENIED";
    const {
      rows: [e],
    } = await db.query(
      `UPDATE enrollments e SET tutor_id=$1,status='ASSIGNED',assigned_at=now()
 WHERE e.id=$2 AND ${eligible}
 RETURNING e.start_date::text,e.cadence,e.purchased_minutes,e.delivery_mode,e.branch_id,${slots} AS slots,${programs} AS lesson`,
      [tutor, id],
    );
    if (!e) return "ALREADY_ASSIGNED";
    const pattern: WeeklySlot[] = e.slots;
    const startDate = parseLocalDate(e.start_date);
    if (!startDate || !pattern?.length || !e.lesson) return "INVALID_SCHEDULE";
    const sessions = generateSessions({
      slots: pattern,
      startDate,
      cadence: e.cadence,
      budgetMinutes: e.purchased_minutes,
      timeZone: "Asia/Manila",
    });
    const starts = sessions.map((s) => s.startsAt),
      ends = sessions.map((s) => s.endsAt);
    if (e.branch_id) {
      const branch = await db.query(
        "SELECT capacity FROM branches WHERE id=$1 AND active FOR UPDATE",
        [e.branch_id],
      );
      if (!branch.rowCount) return "BRANCH_FULL";
      // Half-hour boundaries allow bookings that touch but never overlap.
      const full = await db.query(
        `SELECT 1 FROM unnest($1::timestamptz[],$2::timestamptz[]) AS span(a,b)
 CROSS JOIN LATERAL generate_series(a,b-interval '30 minutes', interval '30 minutes') AS tick(t)
 JOIN sessions s ON s.branch_id=$3 AND s.cancelled_at IS NULL AND s.starts_at<t+interval '30 minutes' AND s.ends_at>t
 GROUP BY t HAVING count(*) >= $4 LIMIT 1`,
        [starts, ends, e.branch_id, branch.rows[0].capacity],
      );
      if (full.rowCount) return "BRANCH_FULL";
    }
    await db.query(
      `INSERT INTO slots(enrollment_id,effective_from,day_of_week,start_minute,end_minute)
 SELECT enrollment_id,$2,day_of_week,start_minute,end_minute FROM slots WHERE enrollment_id=$1 AND effective_from IS NULL`,
      [id, e.start_date],
    );
    await db.query(
      `INSERT INTO sessions(enrollment_id,tutor_id,starts_at,ends_at,lesson,delivery_mode,branch_id,source,created_by_id)
 SELECT $1,$2,a,b,$3,$4,$5,'GENERATED',$2 FROM unnest($6::timestamptz[],$7::timestamptz[]) AS span(a,b)`,
      [id, tutor, e.lesson, e.delivery_mode, e.branch_id, starts, ends],
    );
    await db.query("COMMIT");
    committed = true;
    return "ASSIGNED";
  } finally {
    try {
      if (!committed) await db.query("ROLLBACK");
    } finally {
      db.release();
    }
  }
}
