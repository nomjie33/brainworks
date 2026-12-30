import { cancel } from "@/server/services/tutor-sessions";
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return cancel(req, (await params).id);
}
