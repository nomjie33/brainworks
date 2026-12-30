import { pathToFileURL } from "node:url";
import { Client } from "pg";

// No-session records need a separate policy. Never infer a date from a submission.
const eligible = `
SELECT s.id FROM students s JOIN enrollments e ON e.student_id=s.id
LEFT JOIN sessions x ON x.enrollment_id=e.id
WHERE NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.entity='student'
 AND a.entity_id=s.id AND a.action='RETENTION_REDACTED')
GROUP BY s.id
HAVING bool_and(e.status IN ('CANCELLED','COMPLETED'))
 AND max(x.ends_at) FILTER (WHERE x.cancelled_at IS NULL) <= now() - interval '2 years'
 AND max(e.submitted_at) <= now() - interval '2 years'
 AND NOT EXISTS (SELECT 1 FROM enrollments r JOIN release_requests q ON q.enrollment_id=r.id
 WHERE r.student_id=s.id AND q.status='PENDING')
 AND NOT EXISTS (SELECT 1 FROM enrollments r JOIN email_log l ON l.enrollment_id=r.id
 WHERE r.student_id=s.id AND l.claimed_until > now())`;

export async function retention(db, apply = false) {
  await db.query("BEGIN");
  let committed = false;
  try {
    await db.query("SET LOCAL TIME ZONE 'UTC'");
    if (!apply) {
      const { rows } = await db.query(
        "SELECT count(*)::integer AS n FROM (" + eligible + ") candidates",
      );
      return rows[0].n;
    }
    // Short maintenance window only. Refuse to wait behind active writers.
    await db.query(
      "LOCK TABLE students,enrollments,sessions,release_requests,email_log,audit_log IN SHARE ROW EXCLUSIVE MODE NOWAIT",
    );
    await db.query("CREATE TEMP TABLE due_students ON COMMIT DROP AS " + eligible);
    await db.query(
      "CREATE TEMP TABLE due_enrollments ON COMMIT DROP AS SELECT id FROM enrollments WHERE student_id IN (SELECT id FROM due_students)",
    );
    await db.query(`UPDATE audit_log SET before_data=NULL,after_data=NULL
      WHERE (entity='enrollment' AND entity_id IN (SELECT id FROM due_enrollments))
      OR (entity='session' AND entity_id IN (SELECT id FROM sessions WHERE enrollment_id IN (SELECT id FROM due_enrollments)))
      OR (entity='student' AND entity_id IN (SELECT id FROM due_students))`);
    await db.query(
      `UPDATE sessions SET lesson='Archived',cancel_reason=NULL WHERE enrollment_id IN (SELECT id FROM due_enrollments)`,
    );
    await db.query(
      `UPDATE release_requests SET reason='Archived' WHERE enrollment_id IN (SELECT id FROM due_enrollments)`,
    );
    await db.query(`UPDATE email_log SET recipient=gen_random_uuid()::text||'@example.invalid',provider_id=NULL,last_error=NULL,
      attempts=greatest(attempts,5) WHERE enrollment_id IN (SELECT id FROM due_enrollments)`);
    await db.query(`UPDATE enrollments SET reference_code=gen_random_uuid()::text,notes=NULL,submission_key=NULL,submission_digest=NULL,
      payment_method=NULL,payment_reference=NULL WHERE id IN (SELECT id FROM due_enrollments)`);
    await db.query(`UPDATE students SET first_name='Archived',last_name='Student',email=gen_random_uuid()::text||'@example.invalid',
      phone='Removed',grade_level='Removed',school=NULL,guardian_name=CASE WHEN is_minor THEN 'Removed' END,guardian_relation=CASE WHEN is_minor THEN 'Removed' END,
      guardian_email=CASE WHEN is_minor THEN gen_random_uuid()::text||'@example.invalid' END,guardian_phone=CASE WHEN is_minor THEN 'Removed' END WHERE id IN (SELECT id FROM due_students)`);
    const { rowCount } = await db.query(`INSERT INTO audit_log(action,entity,entity_id)
      SELECT 'RETENTION_REDACTED','student',id FROM due_students`);
    await db.query("COMMIT");
    committed = true;
    return rowCount;
  } finally {
    if (!committed) await db.query("ROLLBACK");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const connectionString = process.env.RETENTION_DATABASE_URL;
  if (!connectionString) throw Error("Specify a maintenance database explicitly.");
  const apply = process.argv[2] === "--apply";
  if (
    apply &&
    process.env.RETENTION_CONFIRM_DATABASE !== new URL(connectionString).pathname.slice(1)
  )
    throw Error("Confirm the maintenance database name before redaction.");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    console.log(apply ? "Redacted records" : "Eligible records", await retention(db, apply));
  } finally {
    await db.end();
  }
}
