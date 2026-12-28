import { poolRequest } from "@/server/services/tutor.service";
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return poolRequest(req, (await params).id);
}
