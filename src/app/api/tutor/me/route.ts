import { auth } from "@/server/services/auth";
import { requireRole } from "@/server/services/access.service";
import { getEnv } from "@/lib/env";
export async function GET() {
  if (!getEnv().FLAG_TUTOR_PORTAL) return new Response(null, { status: 404 });
  const result = await requireRole((await auth())?.user?.id, "TUTOR");
  return Response.json(
    result.status === 200
      ? result.staff
      : {
          error: {
            code: result.status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN",
            message: "Access denied.",
            fields: {},
          },
        },
    { status: result.status, headers: { "Cache-Control": "private, no-store" } },
  );
}
