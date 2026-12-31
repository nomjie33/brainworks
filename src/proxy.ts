import { NextResponse, type NextRequest } from "next/server";

// The hosting rehearsal exposes only its closed landing page and health probe.
export function proxy(request: NextRequest) {
  if (process.env.BRAINWORKS_NETLIFY_TEST !== "true") return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (path === "/check" && ["GET", "POST"].includes(request.method)) return NextResponse.next();
  if (
    ["GET", "HEAD"].includes(request.method) &&
    (path === "/" || path === "/api/health" || path.startsWith("/_next/static/"))
  )
    return NextResponse.next();
  return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}
