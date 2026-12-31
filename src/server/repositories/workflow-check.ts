import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import sql from "./check-sql.json";
import { isolated } from "./pool";
import { submit, withinLimit } from "../services/submission.service";
import { adminWrite } from "./admin.repository";
import { claimStudent, readPool } from "./tutor-pool";
import { weekSessions, cancelSession } from "./tutor-sessions";
import { bookSession } from "./add-session";
import { transition } from "./releases";
import { claimAssignments, finishAssignment } from "./assignment-mail";

export async function workflow(token: string, address: string) {
  const url = new URL(process.env.DATABASE_URL!);
  const local =
    process.env.NODE_ENV === "test" &&
    url.hostname === "127.0.0.1" &&
    url.pathname === "/bwload027";
  if (!local) {
    if (
      process.env.URL !== "https://brainworks-8tm8.netlify.app" ||
      process.env.NETLIFY !== "true" ||
      !/^ep-bitter-bird-b4[a-z0-9]+-pooler\.[a-z0-9.-]+\.neon\.tech$/.test(url.hostname)
    )
      throw Error("Target");
    url.hostname = url.hostname.replace("-pooler.", ".");
    url.searchParams.set("sslmode", "verify-full");
  }
  const schema = "bw027_check_" + randomUUID().replaceAll("-", "");
  const db = new Pool({
    connectionString: url.href,
    options: "-c search_path=" + schema,
    max: 1,
    connectionTimeoutMillis: 8000,
  });
  const results: string[] = [];
  let created = false,
    step = "connection";
  function pass(ok: unknown) {
    if (!ok) throw Error("Check failed");
    results.push(step);
  }
  try {
    const info = (
      await db.query(
        "SELECT current_setting('neon.branch_id',true) AS branch, current_setting('search_path') AS path",
      )
    ).rows[0];
    if (
      info.path !== schema ||
      (!local && (!info.branch || info.branch === "br-old-dust-b49a5jzj"))
    )
      throw Error("Isolation");
    await db.query("CREATE SCHEMA " + schema);
    created = true;
    step = "isolated fixtures";
    await db.query(sql);
    pass((await db.query("SELECT current_schema() AS name")).rows[0].name === schema);
    await isolated.run(db, async () => {
      step = "visitor limit";
      pass(await withinLimit(address));
      step = "sixth attempt blocked, separate counter allowed";
      const sample = randomUUID();
      const attempts = await Promise.all(Array.from({ length: 6 }, () => withinLimit(sample)));
      pass(attempts.filter(Boolean).length === 5 && (await withinLimit(randomUUID())));
      step = "enrollment and verification";
      const date = new Date(Date.now() + 10 * 86400000);
      const input = {
        firstName: "Sample",
        lastName: "Test",
        email: "workflow@example.invalid",
        phone: "0000000000",
        gradeLevel: "College",
        isMinor: false,
        consent: "yes",
        offeringIds: ["math"],
        purchasedHours: 3,
        deliveryMode: "IN_PERSON",
        branchId: "south",
        cadence: "WEEKLY",
        startDate: date.toISOString().slice(0, 10),
        slots: [{ dayOfWeek: date.getUTCDay() || 7, startMinute: 600, endMinute: 660 }],
        submissionKey: randomUUID(),
        token,
      };
      const saved = await submit(input);
      step += " " + saved.status;
      pass(saved.status === 201);
      const { id, amount_due } = (
        await db.query("SELECT id,amount_due FROM enrollments WHERE submission_key=$1", [
          input.submissionKey,
        ])
      ).rows[0];
      step = "payment";
      await adminWrite("admin", {
        kind: "payment",
        id,
        method: "Synthetic",
        reference: "TEST",
        amount: amount_due,
        paidAt: new Date().toISOString(),
      });
      pass(Number(amount_due) === 1501.5);
      step = "assignment";
      pass((await claimStudent("mentor", id)) === "ASSIGNED");
      const later = (hours: number) => new Date(Date.now() + hours * 3600000);
      step = "calendar";
      const sessions = (await weekSessions("mentor", later(144), later(800), false)).filter(
        (x) => x.enrollmentId === id,
      );
      pass(sessions.length === 3);
      step = "72 hour notification and retry";
      const jobs = (hours: number) => claimAssignments(later(hours), input.email);
      if ((await jobs(71)).length) throw Error();
      const [job] = await jobs(73);
      if (job?.id !== id) throw Error();
      await finishAssignment(job, null, later(73));
      if ((await jobs(73.5)).length) throw Error();
      const [retry] = await jobs(75);
      pass(retry?.attempts === 2);
      const startsAt = new Date(sessions[1].startsAt);
      const booking = {
        enrollmentId: id,
        startsAt,
        endsAt: new Date(+startsAt + 3600000),
        date: startsAt.toISOString().slice(0, 10),
        deliveryMode: "IN_PERSON" as const,
        branchId: "south",
        source: "MAKEUP" as const,
        lesson: "Test",
      };
      await db.query(
        "UPDATE sessions SET starts_at=now()-interval '35 minutes',ends_at=now()+interval '25 minutes' WHERE id=$1",
        [sessions[0].id],
      );
      step = "cancellation charge";
      const cancelled = await cancelSession("mentor", sessions[0].id, "Test");
      pass(typeof cancelled === "object" && cancelled.chargedMinutes === 30);
      step = "capacity rejection";
      const other = { ...booking, enrollmentId: "assigned", endsAt: new Date(+startsAt + 1800000) };
      pass((await bookSession("mentor", other)) === "BRANCH_FULL");
      step = "make-up";
      const start = later(24 * 28);
      start.setUTCHours(3, 0, 0, 0);
      pass(
        typeof (await bookSession("mentor", {
          ...booking,
          date: start.toISOString().slice(0, 10),
          startsAt: start,
          endsAt: new Date(+start + 1800000),
        })) === "object",
      );
      step = "admin release";
      await transition("admin", "release", id, "Synthetic test");
      pass(
        (await db.query("SELECT status FROM enrollments WHERE id=$1", [id])).rows[0].status ===
          "PAYMENT_CONFIRMED",
      );
      step = "pool";
      await db.query(`INSERT INTO enrollments(id,reference_code,student_id,delivery_mode,purchased_minutes,cadence,start_date,status,payment_confirmed_at)
        SELECT 'load'||i,'load'||i,'learner','ONLINE',600,'WEEKLY',current_date,'PAYMENT_CONFIRMED',now() FROM generate_series(1,100)i;
        INSERT INTO enrollment_offerings SELECT 'load'||i,'math' FROM generate_series(1,100)i;
        INSERT INTO slots(enrollment_id,day_of_week,start_minute,end_minute) SELECT 'load'||i,1,600,660 FROM generate_series(1,100)i`);
      const t = Date.now();
      const pool = await readPool("mentor");
      step += " " + (Date.now() - t) + " ms for 101 requests";
      pass(pool.others.length === 101);
    });
  } catch (error) {
    if (local) console.error(error);
    results.push("FAILED " + step);
  } finally {
    try {
      if (created) {
        await db.query("DROP SCHEMA " + schema + " CASCADE");
        results.push("Temporary schema removed");
      }
    } finally {
      await db.end();
    }
  }
  return results;
}
