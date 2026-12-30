import { releases } from "@/server/services/releases";
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return releases(req, "release", (await params).id);
}
