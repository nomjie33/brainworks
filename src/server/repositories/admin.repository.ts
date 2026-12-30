import { readCenter } from "./center";
import { getPool } from "./pool";
import type { AdminCommand } from "@/schemas/admin";
export class AdminConflict extends Error {}
export type RequestRow = {
  id: string;
  reference: string;
  name: string;
  status: string;
  amountDue: string | null;
  paymentAmount: string | null;
  minutes: number;
};
export function adminRead(
  command: Extract<
    AdminCommand,
    { kind: "tutors" | "categories" | "branches" | "list" | "settings" | "rates" }
  >,
) {
  const db = getPool();
  switch (command.kind) {
    case "tutors":
      return db
        .query<{ id: string; name: string; email: string; active: boolean }>(
          "SELECT id,name,email,active FROM staff WHERE role='TUTOR' ORDER BY name,id",
        )
        .then((r) => ({ tutors: r.rows }));
    case "categories":
      return db
        .query<{ id: string; name: string; active: boolean }>(
          "SELECT id,name,active FROM categories ORDER BY sort_order,name,id",
        )
        .then((r) => ({ categories: r.rows }));
    case "branches":
      return db
        .query<{ id: string; name: string; address: string; capacity: number; active: boolean }>(
          "SELECT id,name,address,capacity,active FROM branches ORDER BY name,id",
        )
        .then((r) => ({ branches: r.rows }));
    case "list":
      return db
        .query<RequestRow>(
          `SELECT e.id,e.reference_code AS reference,concat_ws(' ',s.first_name,s.last_name) AS name,e.status,e.amount_due AS "amountDue",e.payment_amount AS "paymentAmount",e.purchased_minutes AS minutes
 FROM enrollments e JOIN students s ON s.id=e.student_id
 WHERE ($1='' OR e.status=$1) AND strpos(lower(concat_ws(' ',e.reference_code,s.first_name,s.last_name)),lower($2))>0
 ORDER BY e.submitted_at DESC,e.id LIMIT 50 OFFSET $3`,
          [command.status, command.q, command.offset],
        )
        .then((r) => ({ enrollments: r.rows }));
    case "settings":
      return db
        .query<{ value: string }>("SELECT value FROM settings WHERE key='paymentInstructions'")
        .then(async (r) => ({
          center: await readCenter(db),
          paymentInstructions: r.rows[0]?.value ?? "",
        }));
    case "rates":
      return db
        .query<{
          id: string;
          name: string;
          hourlyRate: string | null;
          categoryId: string;
          active: boolean;
        }>(
          'SELECT id,name,hourly_rate AS "hourlyRate",category_id AS "categoryId",active FROM offerings ORDER BY name,id',
        )
        .then((r) => ({ offerings: r.rows }));
  }
}
export async function adminWrite(
  actor: string,
  command: Extract<
    AdminCommand,
    {
      kind:
        | "createTutor"
        | "editTutor"
        | "createCategory"
        | "editCategory"
        | "createOffering"
        | "createBranch"
        | "editBranch"
        | "payment"
        | "center"
        | "instructions"
        | "rate";
    }
  >,
) {
  const db = await getPool().connect();
  try {
    await db.query("BEGIN");
    if (
      !(
        await db.query("SELECT 1 FROM staff WHERE active AND role='ADMIN' AND id=$1 FOR SHARE", [
          actor,
        ])
      ).rowCount
    )
      throw new AdminConflict("FORBIDDEN");
    let before, after, entity, id;
    if (
      command.kind === "createTutor" ||
      command.kind === "createCategory" ||
      command.kind === "createOffering"
    ) {
      before = null;
      if (command.kind === "createTutor") {
        entity = "tutor";
        after = (
          await db.query(
            "INSERT INTO staff(name,email,active,role) VALUES($1,$2,$3,'TUTOR') RETURNING id,name,email,active",
            [command.name, command.email, command.active],
          )
        ).rows[0];
      } else if (command.kind === "createCategory") {
        entity = "category";
        after = (
          await db.query(
            "INSERT INTO categories(name,active) VALUES($1,$2) RETURNING id,name,active",
            [command.name, command.active],
          )
        ).rows[0];
      } else {
        entity = "offering";
        after = (
          await db.query(
            "INSERT INTO offerings(name,active,category_id,hourly_rate) SELECT $1,$2,id,$4 FROM categories WHERE id=$3 AND active RETURNING *",
            [command.name, command.active, command.categoryId, command.hourlyRate],
          )
        ).rows[0];
        if (!after) throw new AdminConflict("NOT_FOUND");
      }
      id = after.id;
    } else if (command.kind === "editTutor" || command.kind === "editCategory") {
      id = command.id;
      const tutor = command.kind === "editTutor";
      entity = tutor ? "tutor" : "category";
      const table = tutor ? "staff" : "categories";
      const where = tutor ? "id=$1 AND role='TUTOR'" : "id=$1";
      before = (
        await db.query(`SELECT id,name,active FROM ${table} WHERE ${where} FOR UPDATE`, [id])
      ).rows[0];
      if (!before) throw new AdminConflict("NOT_FOUND");
      after = (
        await db.query(
          `UPDATE ${table} SET name=coalesce($2,name),active=coalesce($3,active) WHERE ${where} RETURNING id,name,active`,
          [id, command.name, command.active],
        )
      ).rows[0];
      if (tutor && !after.active) {
        await db.query("DELETE FROM login_tokens WHERE staff_id=$1", [id]);
        await db.query("DELETE FROM staff_sessions WHERE staff_id=$1", [id]);
      }
    } else if (command.kind === "createBranch") {
      entity = "branch";
      before = null;
      after = (
        await db.query(
          "INSERT INTO branches(name,address,capacity,active) VALUES ($1,$2,$3,$4) RETURNING id,name,address,capacity,active",
          [command.name, command.address, command.capacity, command.active],
        )
      ).rows[0];
      id = after.id;
    } else if (command.kind === "editBranch") {
      entity = "branch";
      id = command.id;
      before = (
        await db.query(
          "SELECT id,name,address,capacity,active FROM branches WHERE id=$1 FOR UPDATE",
          [id],
        )
      ).rows[0];
      if (!before) throw new AdminConflict("NOT_FOUND");
      if (command.capacity !== undefined && command.capacity < before.capacity) {
        // Group simultaneous arrivals and departures before counting occupancy.
        const overflow = await db.query(
          `WITH bookings AS (
          SELECT starts_at,ends_at FROM sessions WHERE branch_id=$1 AND cancelled_at IS NULL AND ends_at>now()
        ), events AS (
          SELECT starts_at AS t,1 AS delta FROM bookings UNION ALL SELECT ends_at,-1 FROM bookings
        ), peaks AS (SELECT sum(sum(delta)) OVER(ORDER BY t) AS occupied FROM events GROUP BY t)
        SELECT 1 FROM peaks WHERE occupied>$2 LIMIT 1`,
          [id, command.capacity],
        );
        if (overflow.rowCount) throw new AdminConflict("CAPACITY_TOO_LOW");
      }
      after = (
        await db.query(
          "UPDATE branches SET name=coalesce($2,name),address=coalesce($3,address),capacity=coalesce($4,capacity),active=coalesce($5,active) WHERE id=$1 RETURNING id,name,address,capacity,active",
          [id, command.name, command.address, command.capacity, command.active],
        )
      ).rows[0];
    } else if (command.kind === "payment") {
      entity = "enrollment";
      id = command.id;
      before = (await db.query("SELECT status FROM enrollments WHERE id=$1 FOR UPDATE", [id]))
        .rows[0];
      if (!before) throw new AdminConflict("NOT_FOUND");
      if (before.status !== "SUBMITTED") throw new AdminConflict("INVALID_STATE");
      after = (
        await db.query(
          `UPDATE enrollments SET status='PAYMENT_CONFIRMED',payment_confirmed_at=now(),payment_confirmed_by_id=$2,payment_amount=$3,payment_reference=$4,payment_method=$5,paid_at=$6 WHERE id=$1
 RETURNING status,payment_confirmed_at,payment_amount,payment_reference,payment_method,paid_at`,
          [id, actor, command.amount, command.reference, command.method, command.paidAt],
        )
      ).rows[0];
      await db.query(
        `INSERT INTO email_log(enrollment_id,type,recipient)
 SELECT e.id,'PAYMENT_CONFIRMED',lower(recipient) FROM enrollments e JOIN students s ON s.id=e.student_id
 CROSS JOIN LATERAL unnest(ARRAY[s.email,CASE WHEN s.is_minor THEN s.guardian_email END]) AS addresses(recipient)
 WHERE e.id=$1 AND recipient IS NOT NULL ON CONFLICT DO NOTHING`,
        [id],
      );
    } else if (command.kind === "rate") {
      entity = "offering";
      id = command.id;
      before = (await db.query("SELECT * FROM offerings WHERE id=$1 FOR UPDATE", [id])).rows[0];
      if (!before) throw new AdminConflict("NOT_FOUND");
      after = (
        await db.query(
          "UPDATE offerings SET hourly_rate=coalesce($2,hourly_rate),name=coalesce($3,name),active=coalesce($4,active),category_id=coalesce($5,category_id) WHERE id=$1 RETURNING *",
          [id, command.hourlyRate, command.name, command.active, command.categoryId],
        )
      ).rows[0];
    } else {
      entity = "setting";
      id = command.kind === "center" ? "centerSchedule" : "paymentInstructions";
      await db.query("SELECT pg_advisory_xact_lock(730009)");
      before = (await db.query("SELECT value FROM settings WHERE key=$1", [id])).rows[0] ?? null;
      after = (
        await db.query(
          "INSERT INTO settings(key,value) VALUES ($1,$2::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value RETURNING value",
          [
            id,
            JSON.stringify(
              command.kind === "center" ? command.center : command.paymentInstructions,
            ),
          ],
        )
      ).rows[0];
    }
    await db.query(
      "INSERT INTO audit_log(actor_id,action,entity,entity_id,before_data,after_data) VALUES ($1,$2,$3,$4,$5,$6)",
      [actor, command.kind, entity, id, before, after],
    );
    await db.query("COMMIT");
    return { id, ...after };
  } catch (e) {
    await db.query("ROLLBACK");
    if (e instanceof Error && "code" in e) {
      if (e.code === "23505") throw new AdminConflict("DUPLICATE");
      if (e.code === "23503") throw new AdminConflict("NOT_FOUND");
    }
    throw e;
  } finally {
    db.release();
  }
}
