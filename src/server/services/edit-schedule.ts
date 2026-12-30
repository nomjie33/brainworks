import { centerSettings } from "./center";
import { z } from "zod";
import { tutorRequest, fail, reply } from "./tutor.service";
import { replaceSchedule } from "@/server/repositories/edit-schedule";
import { parseLocalDate } from "@/domain/time/zoned";
import { findOverlaps, validateSlot } from "@/domain/schedule/validate";
const schema = z
  .object({
    effectiveFrom: z.string().length(10),
    cadence: z.enum(["WEEKLY", "BIWEEKLY"]),
    slots: z
      .array(
        z
          .object({
            dayOfWeek: z.number().int(),
            startMinute: z.number().int(),
            endMinute: z.number().int(),
          })
          .strict(),
      )
      .min(1)
      .max(252),
  })
  .strict();
export function editSchedule(req: Request, id: string) {
  return tutorRequest(req, async (tutor) => {
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
      return fail(415, "INVALID_FORMAT", "Send JSON.");
    const parsed = schema.safeParse(await req.json().catch(() => null));
    if (!parsed.success || !parseLocalDate(parsed.data.effectiveFrom))
      return fail(422, "INVALID_SCHEDULE", "Check the date, cadence and slots.");
    const { slots } = parsed.data;
    const config = await centerSettings();
    const issue =
      slots.flatMap((s) => validateSlot(s, "slots", config))[0] ?? findOverlaps(slots)[0];
    if (issue) return fail(422, issue.code, issue.message);
    const result = await replaceSchedule(tutor, id, parsed.data, config.timeZone);
    if (result === "NOT_FOUND") return fail(404, result, "Student unavailable.");
    if (result === "BRANCH_FULL") return fail(409, result, "The branch is full or unavailable.");
    if (result === "INVALID_DATE")
      return fail(
        422,
        result,
        "Choose a date on or after enrollment with only future start times.",
      );
    if (result === "CONFLICT") return fail(409, result, "A session overlaps a retained booking.");
    if (result.error) return fail(422, "INSUFFICIENT_HOURS", result.error);
    return reply(result);
  });
}
