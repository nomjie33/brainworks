import { listOfferings } from "@/server/services/catalog.service";
export const dynamic = "force-dynamic";
export async function GET() {
  const result = await listOfferings();
  return Response.json(result.ok ? { categories: result.data } : { error: result.error }, {
    status: result.ok ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
