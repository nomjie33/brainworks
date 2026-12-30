import { auth } from "./auth";
import { requireRole } from "./access.service";
import { getEnv } from "@/lib/env";
import { claimStudent, readPool } from "@/server/repositories/tutor-pool";
import { studentsForTutor } from "@/server/repositories/students";
import { readBookingBranches } from "@/server/repositories/students";
export function bookingOptions(req: Request) {
  return tutorRequest(req, async (tutor) =>
    reply({
      students: (await studentsForTutor(tutor)).filter((s) => s.status === "active"),
      branches: await readBookingBranches(),
    }),
  );
}

export function studentRequest(req: Request, id?: string) {
  return tutorRequest(req, async (tutor) => {
    if (id !== undefined) {
      if (!id) return fail(404, "NOT_FOUND", "Student unavailable.");
      const [student] = await studentsForTutor(tutor, id);
      return student ? reply(student) : fail(404, "NOT_FOUND", "Student unavailable.");
    }
    const status = new URL(req.url).searchParams.get("status") ?? "active";
    if (!["active", "completed"].includes(status))
      return fail(422, "INVALID_STATUS", "Choose active or completed.");
    return reply((await studentsForTutor(tutor)).filter((s) => s.status === status));
  });
}

export function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}
export function fail(status: number, code: string, message: string) {
  return reply({ error: { code, message, fields: {} } }, status);
}
export async function tutorRequest(req: Request, work: (id: string) => Promise<Response>) {
  try {
    if (!getEnv().FLAG_TUTOR_PORTAL) return fail(404, "DISABLED", "Portal unavailable.");
    const access = await requireRole((await auth())?.user?.id, "TUTOR");
    if (access.status !== 200) return fail(access.status, "DENIED", "Access denied.");
    if (
      req.method !== "GET" &&
      req.headers.get("origin") !== new URL(process.env.AUTH_URL || req.url).origin
    )
      return fail(403, "DENIED", "Invalid origin.");
    return await work(access.staff.id);
  } catch {
    return fail(500, "UNAVAILABLE", "Unable to complete this request. Please try again.");
  }
}
export function poolRequest(req: Request, id?: string) {
  return tutorRequest(req, async (tutor) => {
    if (req.method === "POST" && id) {
      const result = await claimStudent(tutor, id);
      if (result === "ASSIGNED") return reply({ id, status: result });
      if (result === "DENIED") return fail(403, result, "Access denied.");
      if (result === "BRANCH_FULL")
        return fail(409, result, "The branch is full during this schedule.");
      if (result === "INVALID_SCHEDULE")
        return fail(422, result, "This request needs a schedule and program.");
      return fail(409, result, "This student has just been accepted by another tutor.");
    }
    const data = await readPool(tutor, id);
    return data ? reply(data) : fail(404, "NOT_FOUND", "This request is no longer available.");
  });
}
