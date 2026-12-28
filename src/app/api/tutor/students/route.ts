import { tutorRequest, reply, fail } from "@/server/services/tutor.service";
import { studentsForTutor } from "@/server/repositories/students";
export function GET(req: Request) {
  return tutorRequest(req, async (tutor) => {
    const status = new URL(req.url).searchParams.get("status") ?? "active";
    if (!["active", "completed"].includes(status))
      return fail(422, "INVALID_STATUS", "Choose active or completed.");
    return reply((await studentsForTutor(tutor)).filter((s) => s.status === status));
  });
}
