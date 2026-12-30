import { lessonHours } from "@/domain/config";
import { getPool } from "./pool";
import { readCenter } from "./center";
import { findOverlaps, validateSlot } from "@/domain/schedule/validate";
import { hasCapacity } from "./capacity";
import { computeLedger, checkScheduleEdit } from "@/domain/hours/ledger";
import { generateSessions } from "@/domain/schedule/generate";
import { weeklyLoadMinutes, type WeeklySlot, type Cadence } from "@/domain/schedule/types";
import {
  parseLocalDate,
  zonedToInstant,
  instantToZoned,
  formatLocalDate,
} from "@/domain/time/zoned";

export async function replaceSchedule(
  tutor: string,
  id: string,
  edit: { effectiveFrom: string; cadence: Cadence; slots: WeeklySlot[] },
) {
  const db = await getPool().connect();
  let committed = false;
  try {
    await db.query("BEGIN");
    const {
      rows: [e],
    } = await db.query(
      `SELECT e.cadence,e.start_date::text,e.purchased_minutes,e.delivery_mode,e.branch_id,
(SELECT string_agg(o.name,', ' ORDER BY o.name) FROM enrollment_offerings eo JOIN offerings o ON eo.offering_id=o.id WHERE eo.enrollment_id=e.id) AS lesson
FROM enrollments e WHERE e.id=$1 AND e.tutor_id=$2 AND e.status='ASSIGNED' FOR UPDATE`,
      [id, tutor],
    );
    if (!e) return "NOT_FOUND";
    const hours = lessonHours(await readCenter(db), e.delivery_mode);
    const zone = hours.timeZone;
    const issue =
      edit.slots.flatMap((slot) => validateSlot(slot, "slots", hours))[0] ??
      findOverlaps(edit.slots)[0];
    if (issue) return { issue };
    const now = new Date(),
      date = parseLocalDate(edit.effectiveFrom);
    if (
      !date ||
      edit.effectiveFrom < e.start_date ||
      edit.effectiveFrom < formatLocalDate(instantToZoned(now, zone).date)
    )
      return "INVALID_DATE";
    const from = zonedToInstant(date, 0, zone);
    const history = async () =>
      (
        await db.query(
          `SELECT id,starts_at AS "startsAt",ends_at AS "endsAt",cancelled_at AS "cancelledAt",charged_minutes AS "chargedMinutes",source FROM sessions WHERE enrollment_id=$1 ORDER BY starts_at,id`,
          [id],
        )
      ).rows;
    const rows = await history();
    const replaced = rows.filter(
      (s) => !s.cancelledAt && s.source === "GENERATED" && s.startsAt >= from && s.startsAt > now,
    );
    const minutes = replaced.reduce((sum, s) => sum + (s.endsAt - s.startsAt) / 60000, 0);
    const budget = checkScheduleEdit(
      computeLedger(e.purchased_minutes, rows, now),
      minutes,
      weeklyLoadMinutes(edit.slots),
    );
    if (!budget.ok) return { error: budget.issues[0].message };
    const sessions = generateSessions({
      ...edit,
      startDate: date,
      budgetMinutes: budget.value.regenerationBudgetMinutes,
      timeZone: zone,
    });
    if (sessions.some((s) => s.startsAt <= now)) return "INVALID_DATE";
    const starts = sessions.map((s) => s.startsAt),
      ends = sessions.map((s) => s.endsAt);
    await db.query(
      "DELETE FROM sessions WHERE enrollment_id=$1 AND id=ANY($2::text[]) AND cancelled_at IS NULL",
      [id, replaced.map((s) => s.id)],
    );
    const overlap = await db.query(
      `SELECT 1 FROM sessions s JOIN unnest($2::timestamptz[],$3::timestamptz[]) span(a,b) ON starts_at<b AND ends_at>a WHERE enrollment_id=$1 AND cancelled_at IS NULL LIMIT 1`,
      [id, starts, ends],
    );
    if (overlap.rowCount) return "CONFLICT";
    if (!(await hasCapacity(db, e.branch_id, starts, ends))) return "BRANCH_FULL";
    const old = await db.query(
      "SELECT effective_from::text,day_of_week,start_minute,end_minute FROM slots WHERE enrollment_id=$1 AND effective_from IS NOT NULL ORDER BY effective_from,day_of_week,start_minute",
      [id],
    );
    await db.query("DELETE FROM slots WHERE enrollment_id=$1 AND effective_from>=$2", [
      id,
      edit.effectiveFrom,
    ]);
    await db.query("UPDATE enrollments SET cadence=$2 WHERE id=$1", [id, edit.cadence]);
    await db.query(
      `INSERT INTO slots(enrollment_id,effective_from,day_of_week,start_minute,end_minute)
SELECT $1,$2,d,a,b FROM unnest($3::int[],$4::int[],$5::int[]) AS span(d,a,b)`,
      [
        id,
        edit.effectiveFrom,
        edit.slots.map((s) => s.dayOfWeek),
        edit.slots.map((s) => s.startMinute),
        edit.slots.map((s) => s.endMinute),
      ],
    );
    await db.query(
      `INSERT INTO sessions(enrollment_id,tutor_id,starts_at,ends_at,lesson,delivery_mode,branch_id,source,created_by_id)
SELECT $1,$2,a,b,$3,$4,$5,'GENERATED',$2 FROM unnest($6::timestamptz[],$7::timestamptz[]) AS span(a,b)`,
      [id, tutor, e.lesson, e.delivery_mode, e.branch_id, starts, ends],
    );
    const saved = await history();
    await db.query(
      `INSERT INTO audit_log(actor_id,action,entity,entity_id,before_data,after_data) VALUES($1,'EDIT_SCHEDULE','enrollment',$2,$3,$4)`,
      [
        tutor,
        id,
        { cadence: e.cadence, slots: old.rows, sessions: replaced },
        { ...edit, sessions },
      ],
    );
    await db.query("COMMIT");
    committed = true;
    return { ledger: computeLedger(e.purchased_minutes, saved, now) };
  } finally {
    try {
      if (!committed) await db.query("ROLLBACK");
    } finally {
      db.release();
    }
  }
}
