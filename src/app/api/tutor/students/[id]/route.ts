import { studentRequest } from "@/server/services/tutor.service";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return studentRequest(req, (await params).id);
}
