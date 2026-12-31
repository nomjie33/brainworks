import { NextResponse, type NextRequest } from "next/server";

// The hosting rehearsal exposes only its closed landing page and health probe.
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (
    request.nextUrl.hostname === "brainworks-8tm8.netlify.app" &&
    ((request.method === "POST" && path === "/login") ||
      (request.method === "GET" &&
        [
          "/login",
          "/login/sent",
          "/login/error",
          "/api/auth/callback/resend",
          "/api/auth/error",
          "/api/auth/verify-request",
          "/staff",
        ].includes(path)))
  )
    return NextResponse.next();
  if (
    ["GET", "HEAD"].includes(request.method) &&
    (path === "/" || path === "/api/health" || path.startsWith("/_next/static/"))
  )
    return NextResponse.next();
  return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
}
