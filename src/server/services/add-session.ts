import { lessonHours } from "@/domain/config";
import { centerSettings } from "./center";
import { z } from "zod";
import { tutorRequest, reply, fail } from "./tutor.service";
import { parseLocalDate, isoDayOfWeek, zonedToInstant } from "@/domain/time/zoned";
import { validateSlot } from "@/domain/schedule/validate";
import { bookSession } from "@/server/repositories/add-session";
const time = z
  .string()
  .regex(/^(?:[01]\d|2[0-3]):(?:00|30)$|^24:00$/)
  .transform((value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3)));
const schema = z
  .object({
    enrollmentId: z.string().min(1).max(160),
    date: z.string().length(10),
    startTime: time,
    endTime: time,
    lesson: z.string().trim().min(1).max(200),
    source: z.enum(["ADDITIONAL", "MAKEUP"]),
    deliveryMode: z.enum(["ONLINE", "IN_PERSON"]),
    branchId: z.string().trim().min(1).max(160).nullish(),
  })
  .strict()
  .refine((x) => Boolean(x.branchId) === (x.deliveryMode === "IN_PERSON"));
export function addSession(req: Request) {
  return tutorRequest(req, async (tutor) => {
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
      return fail(415, "INVALID_FORMAT", "Send JSON.");
    const input = schema.safeParse(await req.json().catch(() => null));
    if (!input.success)
      return fail(422, "INVALID_SESSION", "Check the lesson, location and half-hour times.");
    const data = input.data,
      date = parseLocalDate(data.date);
    if (!date) return fail(422, "INVALID_DATE", "Choose a valid date.");
    const config = lessonHours(await centerSettings(), data.deliveryMode);
    const issue = validateSlot(
      { dayOfWeek: isoDayOfWeek(date), startMinute: data.startTime, endMinute: data.endTime },
      "time",
      config,
    )[0];
    if (issue) return fail(422, issue.code, issue.message);
    const result = await bookSession(tutor, {
      ...data,
      startsAt: zonedToInstant(date, data.startTime, config.timeZone),
      endsAt: zonedToInstant(date, data.endTime, config.timeZone),
    });
    if (result === "NOT_FOUND") return fail(404, result, "Student unavailable.");
    if (result === "INVALID_DATE")
      return fail(422, result, "Choose a future time on or after the enrollment start date.");
    if (result === "CONFLICT")
      return fail(409, result, "This enrollment already has a session at that time.");
    if (result === "BRANCH_FULL") return fail(409, result, "The branch is full or unavailable.");
    if (result === "INSUFFICIENT_HOURS")
      return fail(
        422,
        result,
        "Not enough paid hours. The family must pay for more hours before this session can be booked.",
      );
    return reply(result, 201);
  });
}
