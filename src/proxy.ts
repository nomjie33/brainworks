import { NextResponse, type NextRequest } from "next/server";

// Staging never accepts submissions, staff writes or server actions.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (path === "/challenge" && ["GET", "POST"].includes(request.method)) return NextResponse.next();
  if (
    ["GET", "HEAD"].includes(request.method) &&
    (path === "/" || path === "/api/health" || path.startsWith("/_next/static/"))
  )
    return NextResponse.next();
  return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}
