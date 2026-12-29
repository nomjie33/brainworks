import { z } from "zod";
import { auth } from "./auth";
import { requireRole } from "./access.service";
import { getEnv } from "@/lib/env";
import { reply, fail } from "./tutor.service";
import { releaseList, transition } from "@/server/repositories/releases";
const text = z.string().trim().min(1).max(160);
export async function releases(
  req: Request,
  mode: "tutor" | "admin" | "cancel" | "release",
  id?: string,
) {
  try {
    const tutor = mode === "tutor";
    if (!(tutor ? getEnv().FLAG_TUTOR_PORTAL : getEnv().FLAG_ADMIN_PORTAL))
      return fail(404, "DISABLED", "Portal unavailable.");
    const access = await requireRole((await auth())?.user?.id, tutor ? "TUTOR" : "ADMIN");
    if (access.status !== 200) return fail(access.status, "DENIED", "Access denied.");
    const actor = access.staff.id;
    if (req.method === "GET") return reply(await releaseList(tutor ? actor : null));
    if (req.headers.get("origin") !== new URL(process.env.AUTH_URL || req.url).origin)
      return fail(403, "DENIED", "Invalid origin.");
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
      return fail(415, "INVALID_FORMAT", "Send JSON.");
    const body = await req.json().catch(() => null);
    const parsed = tutor
      ? z
          .strictObject({ enrollmentId: text, reason: z.string().trim().min(1).max(500) })
          .transform((x) => ({ action: "request" as const, id: x.enrollmentId, reason: x.reason }))
          .safeParse(body)
      : mode === "admin"
        ? z
            .strictObject({
              id: text,
              decision: z.enum(["approve", "decline"]),
              confirm: z.literal(true),
            })
            .transform((x) => ({ action: x.decision, id: x.id, reason: undefined }))
            .safeParse(body)
        : z
            .strictObject({ confirm: z.literal(true) })
            .transform(() => ({ action: mode, id: id!, reason: undefined }))
            .safeParse(body);
    if (!parsed.success)
      return fail(
        422,
        "INVALID_FIELDS",
        tutor ? "Give a reason of up to 500 characters." : "Confirm this change.",
      );
    const data = parsed.data;
    const result = await transition(actor, data.action, data.id, data.reason);
    if (!result) return fail(404, "NOT_FOUND", "Record unavailable.");
    if (result === "CONFLICT")
      return fail(409, result, "This record changed. Refresh before retrying.");
    if (result === "NO_HOURS")
      return fail(409, result, "No unused paid hours remain for reassignment.");
    return reply(result);
  } catch {
    return fail(503, "UNAVAILABLE", "Refresh to check the current status.");
  }
}
