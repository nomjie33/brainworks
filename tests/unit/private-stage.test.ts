import { NextRequest } from "next/server";
import { expect, it } from "vitest";
import { proxy } from "@/proxy";

it("keeps submissions, staff routes and mutations closed on staging", () => {
  const response = (path: string, method: string) =>
    proxy(new NextRequest("https://localhost" + path, { method }));
  for (const path of [
    "/enroll",
    "/login",
    "/admin",
    "/tutor",
    "/api/admin/me",
    "/api/tutor/booking-options",
    "/api/public/enrollments",
    "/api/cron/assignment-emails",
    "/api/auth/signin/resend",
  ]) {
    for (const method of ["GET", "POST", "PATCH", "DELETE"])
      expect(response(path, method).status).toBe(404);
  }
  for (const path of ["/", "/api/health", "/_next/static/chunks/test.js"]) {
    expect(response(path, "GET").status).toBe(200);
    expect(response(path, "POST").status).toBe(404);
  }
});
