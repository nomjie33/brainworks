import { computeLedger, isEnrollmentFullyUsed } from "@/domain/hours/ledger";
import { getSessionStatus } from "@/domain/sessions/status";
import { getPool } from "./pool";
export async function readBookingBranches() {
  return (
    await getPool().query("SELECT id,name,address FROM branches WHERE active ORDER BY name,id")
  ).rows;
}
type History = {
  id: string;
  startsAt: string;
  endsAt: string;
  cancelledAt: string | null;
  chargedMinutes: number;
  lesson: string;
  source: import("@/domain/sessions/status").SessionSource;
};
export async function studentsForTutor(tutor: string, id?: string) {
  const { rows } = await getPool().query(
    `SELECT e.id,e.delivery_mode AS "deliveryMode",e.purchased_minutes AS "purchasedMinutes",e.cadence,e.start_date::text AS "startDate",
 s.first_name AS "firstName",s.last_name AS "lastName",s.grade_level AS grade,
 ARRAY(SELECT o.name FROM enrollment_offerings eo JOIN offerings o ON eo.offering_id=o.id WHERE eo.enrollment_id=e.id ORDER BY o.name) AS programs,
 coalesce((SELECT json_agg(json_build_object('id',x.id,'startsAt',x.starts_at,'endsAt',x.ends_at,'cancelledAt',x.cancelled_at,'chargedMinutes',x.charged_minutes,'lesson',x.lesson,'source',x.source,'deliveryMode',x.delivery_mode,'branchId',x.branch_id) ORDER BY x.starts_at,x.id) FROM sessions x WHERE x.enrollment_id=e.id),'[]') AS history
 ${
   id
     ? `,s.email,s.phone,s.guardian_name AS "guardianName",s.guardian_phone AS "guardianPhone",s.guardian_email AS "guardianEmail",
 coalesce((SELECT json_agg(json_build_object('effectiveFrom',effective_from,'dayOfWeek',day_of_week,'startMinute',start_minute,'endMinute',end_minute) ORDER BY effective_from,day_of_week,start_minute) FROM slots WHERE enrollment_id=e.id AND effective_from IS NOT NULL),'[]') AS schedule`
     : ""
 }
 FROM enrollments e JOIN students s ON e.student_id=s.id
 WHERE e.tutor_id=$1 AND e.status IN ('ASSIGNED','COMPLETED') AND ($2::text IS NULL OR e.id=$2)
 ORDER BY s.last_name,s.first_name,e.id`,
    [tutor, id ?? null],
  );
  const now = new Date();
  return rows.map(({ history, ...student }) => {
    const sessions = (history as History[]).map((row) => {
      const timing = {
        ...row,
        startsAt: new Date(row.startsAt),
        endsAt: new Date(row.endsAt),
        cancelledAt: row.cancelledAt ? new Date(row.cancelledAt) : null,
      };
      return { ...timing, status: getSessionStatus(timing, now) };
    });
    const ledger = computeLedger(student.purchasedMinutes, sessions, now);
    return {
      ...student,
      ledger,
      status: isEnrollmentFullyUsed(ledger) ? "completed" : "active",
      nextSession: sessions.find((s) => s.status === "UPCOMING")?.startsAt ?? null,
      ...(id ? { sessions } : {}),
    };
  });
}
