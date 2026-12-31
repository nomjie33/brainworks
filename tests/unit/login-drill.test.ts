import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { testRole, origin } from "@/server/services/login-drill";
it("limits the test to fictional users and blocks all real workflows", () => {
  expect(testRole("administrator@example.invalid")).toBe("ADMIN");
  expect(testRole("tutor@example.invalid")).toBe("TUTOR");
  expect(testRole("other@example.org")).toBeNull();
  const status = (path: string, method: string) =>
    proxy(new NextRequest(origin + path, { method })).status;
  for (const path of [
    "/admin",
    "/tutor",
    "/api/admin/me",
    "/api/public/enrollments",
    "/api/auth/signin/resend",
    "/enroll",
  ]) {
    expect(status(path, "GET")).toBe(404);
    expect(status(path, "POST")).toBe(404);
  }
  expect(status("/login", "POST")).toBe(200);
  expect(status("/staff", "GET")).toBe(200);
  expect(status("/staff", "POST")).toBe(404);
});
