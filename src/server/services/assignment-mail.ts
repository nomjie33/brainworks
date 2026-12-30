import { createHash, timingSafeEqual } from "node:crypto";
import { claimAssignments, finishAssignment } from "@/server/repositories/assignment-mail";
import { mailReady, sendMessage } from "./mail";
import { mailSubject, receiptBody, testDelivery } from "./preview-mail";

const digest = (value: string) => createHash("sha256").update(value).digest();
export async function assignmentCron(request: Request) {
  const { CRON_SECRET, ENABLE_ASSIGNMENT_EMAIL, AUTH_URL, PREVIEW_TEST_INBOX } = process.env;
  const respond = (status: number, data: object) =>
    Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
  if (
    !CRON_SECRET ||
    !timingSafeEqual(
      digest(request.headers.get("authorization") ?? ""),
      digest("Bearer " + CRON_SECRET),
    )
  )
    return respond(401, { error: "Unauthorized" });
  if (ENABLE_ASSIGNMENT_EMAIL !== "true") return respond(200, { disabled: true });
  const inbox = testDelivery() ? PREVIEW_TEST_INBOX?.trim().toLowerCase() : null;
  if (!mailReady() || !AUTH_URL || !AUTH_URL.startsWith("https://") || (testDelivery() && !inbox))
    return respond(503, { error: "Mail configuration unavailable" });
  try {
    const now = new Date();
    const jobs = await claimAssignments(now, inbox ?? null);
    const results = await Promise.all(
      jobs.map(async (job) => {
        const family = job.kind === "TUTOR_ASSIGNED";
        const lines = family
          ? [
              "Your tutor is " + job.tutor,
              "Reference " + job.reference,
              job.contact ? "Tutor contact · " + job.contact : "",
              job.sessions.length
                ? "Your first two weeks of sessions (" + job.zone + ")\n" + job.sessions.join("\n")
                : "Please contact the center to confirm your next session.",
              "Center contact · brainworks.system@gmail.com",
            ]
          : [
              "Unassigned student · " + job.student,
              "Reference " + job.reference,
              "Programs · " + (job.programs || "See enrollment"),
              "Preferred tutor · " + (job.preferred || "No preference"),
              testDelivery()
                ? "Open the Brainworks preview admin list and search for the reference above."
                : new URL("/admin?q=" + encodeURIComponent(job.reference), AUTH_URL).href,
            ];
        let provider = null;
        try {
          provider = await sendMessage({
            to: job.recipient,
            key: job.kind + "/" + job.id + "/" + digest(job.recipient).toString("hex"),
            subject: mailSubject(
              family ? "Brainworks · Your tutor" : "Brainworks · Unassigned student",
            ),
            text: receiptBody(lines.filter(Boolean).join("\n\n")),
          });
        } catch {
          provider = null;
        }
        await finishAssignment(job, provider, now);
        if (!provider && job.attempts >= 5)
          console.error("Assignment email retries exhausted", job.kind);
        return Boolean(provider);
      }),
    );
    const sent = results.filter(Boolean).length;
    return respond(200, { sent, failed: jobs.length - sent });
  } catch {
    return respond(503, { error: "Assignment dispatch unavailable" });
  }
}
