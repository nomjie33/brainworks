import { z } from "zod";
import { tutorRequest, reply, fail } from "./tutor.service";
import { weekSessions, cancelSession } from "@/server/repositories/tutor-sessions";
import { parseLocalDate, isoDayOfWeek, addDays, zonedToInstant } from "@/domain/time/zoned";
import { DEFAULT_SCHEDULING_CONFIG } from "@/domain/config";
export function calendar(req: Request) {
  return tutorRequest(req, async (tutor) => {
    const q = new URL(req.url).searchParams;
    const start = parseLocalDate(q.get("weekStart") ?? "");
    const cancelled = q.get("includeCancelled") ?? "false";
    if (!start || isoDayOfWeek(start) !== 1 || !["true", "false"].includes(cancelled))
      return fail(422, "INVALID_WEEK", "Choose a Monday and a valid cancellation filter.");
    const zone = DEFAULT_SCHEDULING_CONFIG.timeZone;
    return reply(
      await weekSessions(
        tutor,
        zonedToInstant(start, 0, zone),
        zonedToInstant(addDays(start, 7), 0, zone),
        cancelled === "true",
      ),
    );
  });
}
export function cancel(req: Request, id: string) {
  return tutorRequest(req, async (tutor) => {
    const raw = await req.text();
    if (raw && req.headers.get("content-type")?.split(";")[0] !== "application/json")
      return fail(415, "INVALID_FORMAT", "Send JSON.");
    let body: unknown;
    try {
      body = JSON.parse(raw || "{}");
    } catch {
      return fail(400, "INVALID_JSON", "Check the request.");
    }
    const parsed = z
      .object({ reason: z.string().trim().max(500).optional() })
      .strict()
      .safeParse(body);
    if (!parsed.success)
      return fail(422, "INVALID_REASON", "Use a reason of up to 500 characters.");
    const result = await cancelSession(tutor, id, parsed.data.reason || undefined);
    if (result === "NOT_FOUND") return fail(404, result, "Session unavailable.");
    if (result === "ALREADY_CANCELLED")
      return fail(409, result, "This session has already been cancelled.");
    if (result === "REASON_REQUIRED")
      return fail(422, result, "Explain why this completed session needs correction.");
    return reply(result);
  });
}
