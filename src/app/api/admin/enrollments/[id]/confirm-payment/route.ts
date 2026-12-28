import { adminRequest } from "@/server/services/admin.service";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return adminRequest(req, "payment", (await params).id);
}
