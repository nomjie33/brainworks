import { readCenter } from "./center";
import { getPool } from "./pool";

type Job = {
  id: string;
  kind: "TUTOR_ASSIGNED" | "ADMIN_UNASSIGNED_ALERT";
  recipient: string;
  reference: string;
  student: string;
  programs: string;
  preferred: string | null;
  tutor: string | null;
  contact: string | null;
  zone: string;
  sessions: string[];
  attempts: number;
};

// Re-evaluate eligibility on every run, including retries. Manila has no clock changes.
export async function claimAssignments(now: Date, inbox: string | null) {
  const { timeZone } = await readCenter();
  const { rows } = await getPool().query<Job>(
    `
WITH due AS (
 SELECT e.id,e.reference_code AS reference,e.tutor_id,e.payment_confirmed_at,
 CASE WHEN e.tutor_id IS NULL THEN 'ADMIN_UNASSIGNED_ALERT' ELSE 'TUTOR_ASSIGNED' END AS kind,
 lower(r.address) AS recipient, concat_ws(' ',s.first_name,s.last_name) AS student,
 p.name AS preferred,t.name AS tutor,
 CASE WHEN t.share_contact THEN concat_ws(' · ',t.email,t.phone) END AS contact
 FROM enrollments e JOIN students s ON s.id=e.student_id
 LEFT JOIN staff p ON p.id=e.preferred_tutor_id
 LEFT JOIN staff t ON t.id=e.tutor_id AND t.active AND t.role='TUTOR'
 CROSS JOIN LATERAL (
  SELECT s.email AS address WHERE t.id IS NOT NULL
  UNION SELECT s.guardian_email WHERE t.id IS NOT NULL AND s.is_minor
  UNION SELECT a.email FROM staff a WHERE e.tutor_id IS NULL AND a.active AND a.role='ADMIN'
 ) r
 WHERE e.payment_confirmed_at <= $1::timestamptz-interval '72 hours'
 AND ((e.status='ASSIGNED' AND e.assigned_at <= $1 AND t.id IS NOT NULL AND e.tutor_email_sent_at IS NULL)
 OR (e.status='PAYMENT_CONFIRMED' AND e.tutor_id IS NULL AND e.admin_alert_sent_at IS NULL))
 AND r.address IS NOT NULL AND ($2::text IS NULL OR lower(r.address)=$2)
), candidates AS (
 SELECT DISTINCT d.* FROM due d LEFT JOIN email_log l ON l.enrollment_id=d.id AND l.type=d.kind AND l.recipient=d.recipient
 WHERE l.sent_at IS NULL AND coalesce(l.attempts,0)<5 AND (l.claimed_until IS NULL OR l.claimed_until<=$1)
 ORDER BY d.payment_confirmed_at,d.id,d.recipient LIMIT 8
), claimed AS (
 INSERT INTO email_log(enrollment_id,type,recipient,attempts,first_attempt_at,claimed_until)
 SELECT id,kind,recipient,1,$1,$1::timestamptz+interval '5 minutes' FROM candidates
 ON CONFLICT(enrollment_id,type,recipient) DO UPDATE
 SET attempts=email_log.attempts+1,claimed_until=excluded.claimed_until
 WHERE email_log.sent_at IS NULL AND email_log.attempts<5 AND (email_log.claimed_until IS NULL OR email_log.claimed_until<=$1)
 RETURNING enrollment_id,type,recipient,attempts
)
SELECT d.*,c.attempts,
 (SELECT string_agg(o.name,', ' ORDER BY o.name) FROM enrollment_offerings eo JOIN offerings o ON o.id=eo.offering_id WHERE eo.enrollment_id=d.id) AS programs,
 $3::text AS zone,ARRAY(SELECT to_char(x.starts_at AT TIME ZONE $3::text,'YYYY-MM-DD HH24:MI')||' – '||to_char(x.ends_at AT TIME ZONE $3::text,'HH24:MI')||' · '||x.lesson
 FROM sessions x WHERE x.enrollment_id=d.id AND x.tutor_id=d.tutor_id AND x.cancelled_at IS NULL AND x.ends_at>$1
 AND x.starts_at<(SELECT min(y.starts_at) FROM sessions y WHERE y.enrollment_id=d.id AND y.tutor_id=d.tutor_id AND y.cancelled_at IS NULL AND y.ends_at>$1)+interval '14 days'
 ORDER BY x.starts_at) AS sessions
 FROM candidates d JOIN claimed c ON c.enrollment_id=d.id AND c.type=d.kind AND c.recipient=d.recipient`,
    [now, inbox, timeZone],
  );
  return rows;
}
export async function finishAssignment(job: Job, provider: string | null, now: Date) {
  const db = getPool();
  await db.query(
    `UPDATE email_log SET provider_id=$5::text,
sent_at=CASE WHEN $5::text IS NOT NULL THEN $6::timestamptz END,
claimed_until=CASE WHEN $5::text IS NULL THEN $6::timestamptz+interval '1 hour' END,
last_error=CASE WHEN $5::text IS NULL THEN CASE WHEN attempts>=5 THEN 'RETRIES_EXHAUSTED' ELSE 'DELIVERY_FAILED' END END
WHERE enrollment_id=$1 AND type=$2 AND recipient=$3 AND attempts=$4 AND sent_at IS NULL`,
    [job.id, job.kind, job.recipient, job.attempts, provider, now],
  );
  if (!provider) return;
  // A family can have two separate deliveries. Never mark the whole group
  // complete until every current recipient has a successful receipt.
  await db.query(
    `UPDATE enrollments e SET
 tutor_email_sent_at=CASE WHEN $2='TUTOR_ASSIGNED' THEN $3::timestamptz ELSE tutor_email_sent_at END,
 admin_alert_sent_at=CASE WHEN $2='ADMIN_UNASSIGNED_ALERT' THEN $3::timestamptz ELSE admin_alert_sent_at END
 FROM students s WHERE e.id=$1 AND s.id=e.student_id
 AND NOT EXISTS (SELECT 1 FROM (
 SELECT s.email AS address WHERE $2='TUTOR_ASSIGNED'
 UNION SELECT s.guardian_email WHERE $2='TUTOR_ASSIGNED' AND s.is_minor
 UNION SELECT a.email FROM staff a WHERE $2='ADMIN_UNASSIGNED_ALERT' AND a.active AND a.role='ADMIN'
 ) r WHERE r.address IS NOT NULL AND NOT EXISTS (SELECT 1 FROM email_log l WHERE l.enrollment_id=e.id AND l.type=$2 AND l.recipient=lower(r.address) AND l.sent_at IS NOT NULL))`,
    [job.id, job.kind, now],
  );
}
