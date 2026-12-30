import { releases } from "@/server/services/releases";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return releases(req, "cancel", (await params).id);
}
