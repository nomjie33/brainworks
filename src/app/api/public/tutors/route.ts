import { listTutors } from "@/server/services/catalog.service";
export const dynamic = "force-dynamic";
export async function GET() {
  const result = await listTutors();
  return Response.json(result.ok ? { tutors: result.data } : { error: result.error }, {
    status: result.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
