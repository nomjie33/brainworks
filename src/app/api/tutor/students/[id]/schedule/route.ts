import { editSchedule } from "@/server/services/edit-schedule";
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return editSchedule(req, (await params).id);
}
