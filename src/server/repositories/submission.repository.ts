import { createHash, randomBytes } from "node:crypto";
import type { Enrollment } from "@/schemas/enrollment";
import { getPool } from "./pool";
export class InvalidChoice extends Error {}
export async function saveEnrollment(input: Enrollment) {
  const digest = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const db = await getPool().connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [input.submissionKey]);
    const previous = await db.query<{ reference_code: string; submission_digest: string }>(
      "SELECT reference_code,submission_digest FROM enrollments WHERE submission_key=$1",
      [input.submissionKey],
    );
    if (previous.rows.length) {
      if (previous.rows[0].submission_digest !== digest) throw new InvalidChoice("submissionKey");
      await db.query("COMMIT");
      return { referenceCode: previous.rows[0].reference_code, created: false as const };
    }
    const { rows } = await db.query<{ id: string; hourly_rate: string | null; name: string }>(
      `SELECT o.id,o.hourly_rate,o.name FROM offerings o JOIN categories c ON o.category_id=c.id WHERE c.active AND o.active AND o.id=ANY($1) ORDER BY o.id FOR SHARE`,
      [input.offeringIds],
    );
    if (rows.length !== input.offeringIds.length) throw new InvalidChoice("offeringIds");
    const rate = rows[0].hourly_rate;
    if (rows.some((row) => !row.hourly_rate)) throw new InvalidChoice("price");
    if (rows.some((row) => row.hourly_rate !== rate)) throw new InvalidChoice("mixedRates");
    if (
      input.preferredTutorId &&
      !(
        await db.query("SELECT id FROM staff WHERE id=$1 AND active AND role='TUTOR' FOR SHARE", [
          input.preferredTutorId,
        ])
      ).rowCount
    )
      throw new InvalidChoice("preferredTutorId");
    const branch = input.deliveryMode === "IN_PERSON" ? input.branchId : null;
    if (
      branch &&
      !(await db.query("SELECT id FROM branches WHERE active AND id=$1 FOR SHARE", [branch]))
        .rowCount
    )
      throw new InvalidChoice("branchId");
    const g = input.isMinor ? input : null;
    const student = await db.query<{ id: string }>(
      `INSERT INTO students(first_name,last_name,email,phone,grade_level,school,is_minor,guardian_name,guardian_relation,guardian_email,guardian_phone,consent_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now()) RETURNING id`,
      [
        input.firstName,
        input.lastName,
        input.email,
        input.phone,
        input.gradeLevel,
        input.school,
        input.isMinor,
        g?.guardianName,
        g?.guardianRelation,
        g?.guardianEmail,
        g?.guardianPhone,
      ],
    );
    let saved: { id: string; reference_code: string; amount_due: string } | undefined;
    for (let attempt = 0; attempt < 3 && !saved; attempt++) {
      const result = await db.query<{ id: string; reference_code: string; amount_due: string }>(
        `INSERT INTO enrollments(reference_code,student_id,submission_key,delivery_mode,branch_id,hourly_rate,amount_due,notes,purchased_minutes,cadence,start_date,preferred_tutor_id,submission_digest)
 VALUES($1,$2,$3,$4,$5,$6::numeric,round($6::numeric*$7::integer/60,2),$8,$7,$9,$10,$11,$12)
 ON CONFLICT(reference_code) DO NOTHING RETURNING id,reference_code,amount_due`,
        [
          "ENR-" + randomBytes(6).toString("hex").toUpperCase(),
          student.rows[0].id,
          input.submissionKey,
          input.deliveryMode,
          branch,
          rate,
          input.purchasedHours * 60,
          input.notes,
          input.cadence,
          input.startDate,
          input.preferredTutorId || null,
          digest,
        ],
      );
      saved = result.rows[0];
    }
    if (!saved) throw Error("Reference allocation failed");
    await db.query("INSERT INTO enrollment_offerings SELECT $1,unnest($2::text[])", [
      saved.id,
      input.offeringIds,
    ]);
    await db.query(
      `INSERT INTO slots(enrollment_id,day_of_week,start_minute,end_minute)
 SELECT $1,s."dayOfWeek",s."startMinute",s."endMinute" FROM jsonb_to_recordset($2) AS s("dayOfWeek" int,"startMinute" int,"endMinute" int)`,
      [saved.id, JSON.stringify(input.slots)],
    );
    const recipients = [
      ...new Set(input.isMinor ? [input.email, input.guardianEmail] : [input.email]),
    ];
    await db.query(
      "INSERT INTO email_log(enrollment_id,type,recipient) SELECT $1,'ENROLLMENT_RECEIVED',unnest($2::text[])",
      [saved.id, recipients],
    );
    const instructions = (
      await db.query("SELECT value FROM settings WHERE key='paymentInstructions'")
    ).rows[0]?.value;
    await db.query("COMMIT");
    return {
      created: true as const,
      id: saved.id,
      referenceCode: saved.reference_code,
      amount: saved.amount_due,
      recipients,
      programs: rows.map((row) => row.name),
      instructions:
        typeof instructions === "string"
          ? instructions
          : "Please contact the center for payment instructions.",
    };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
export async function recordReceipt(id: string, to: string, providerId: string | null) {
  await getPool().query(
    `UPDATE email_log SET attempts=attempts+1,provider_id=$3::text,sent_at=CASE WHEN $3::text IS NOT NULL THEN now() END,last_error=CASE WHEN $3::text IS NULL THEN 'DELIVERY_FAILED' END WHERE enrollment_id=$1 AND type='ENROLLMENT_RECEIVED' AND recipient=$2 AND sent_at IS NULL`,
    [id, to, providerId],
  );
}
