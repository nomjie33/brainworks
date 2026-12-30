import { lessonHours } from "@/domain/config";
import { readCenter } from "./center";
import { validateSlot } from "@/domain/schedule/validate";
import { hasCapacity } from "./capacity";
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
const revision = "(SELECT max(effective_from) FROM slots WHERE enrollment_id=e.id)";
const slots = `(SELECT json_agg(json_build_object('dayOfWeek',day_of_week,'startMinute',start_minute,'endMinute',end_minute) ORDER BY day_of_week,start_minute) FROM slots WHERE enrollment_id=e.id AND effective_from IS NOT DISTINCT FROM ${revision})`;
const programs = `(SELECT string_agg(o.name,', ' ORDER BY o.name) FROM enrollment_offerings eo JOIN offerings o ON eo.offering_id=o.id WHERE eo.enrollment_id=e.id)`;
export async function readPool(tutor: string, id?: string) {
  const contact = id
    ? ",s.last_name,s.email,s.phone,s.guardian_name,s.guardian_email,s.guardian_phone,e.notes"
    : "";
  const { rows } = await getPool().query(
    `SELECT e.id,s.first_name,s.grade_level,e.delivery_mode,b.name AS branch,(SELECT available_minutes FROM balances WHERE enrollment_id=e.id) AS purchased_minutes,e.cadence,coalesce(${revision},e.start_date)::text AS start_date,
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
 RETURNING e.start_date::text,e.cadence,e.delivery_mode,e.branch_id,${slots} AS slots,${programs} AS lesson,${revision}::text AS revision`,
      [tutor, id],
    );
    if (!e) return "ALREADY_ASSIGNED";
    const pattern: WeeklySlot[] = e.slots;
    const startDate = parseLocalDate(e.revision ?? e.start_date);
    const {
      rows: [balance],
    } = await db.query("SELECT available_minutes FROM balances WHERE enrollment_id=$1", [id]);
    if (!balance?.available_minutes) return "INVALID_SCHEDULE";
    if (!startDate || !pattern?.length || !e.lesson) return "INVALID_SCHEDULE";
    const config = lessonHours(await readCenter(db), e.delivery_mode);
    if (pattern.some((slot) => validateSlot(slot, "slots", config).length))
      return "INVALID_SCHEDULE";
    const sessions = generateSessions({
      slots: pattern,
      startDate,
      cadence: e.cadence,
      budgetMinutes: balance.available_minutes,
      resumeAfter: e.revision ? new Date() : undefined,
      timeZone: config.timeZone,
    });
    const starts = sessions.map((s) => s.startsAt),
      ends = sessions.map((s) => s.endsAt);
    if (!(await hasCapacity(db, e.branch_id, starts, ends))) return "BRANCH_FULL";
    if (!e.revision)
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
