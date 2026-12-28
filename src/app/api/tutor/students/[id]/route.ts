import { tutorRequest, reply, fail } from "@/server/services/tutor.service";
import { studentsForTutor } from "@/server/repositories/students";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return tutorRequest(req, async (tutor) => {
    const { id } = await params;
    const [student] = await studentsForTutor(tutor, id);
    return student ? reply(student) : fail(404, "NOT_FOUND", "Student unavailable.");
  });
}
