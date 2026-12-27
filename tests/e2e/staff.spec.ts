import { test, expect } from "@playwright/test";
import { randomUUID, createHash } from "node:crypto";
import { Client } from "pg";
test("local staff callback, role checks, logout and replay denial", async ({ page, baseURL }) => {
  test.skip(
    process.env.LOCAL_AUTH_FIXTURES !== "true",
    "Requires a disposable local auth database",
  );
  if (
    !baseURL ||
    new URL(baseURL).hostname !== "localhost" ||
    !process.env.AUTH_SECRET ||
    !process.env.DATABASE_URL ||
    new URL(process.env.DATABASE_URL).hostname !== "127.0.0.1" ||
    process.env.ENABLE_STAFF_EMAIL !== "false"
  )
    throw Error("Local auth fixtures only");
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login$/);
  expect((await page.request.get("/api/admin/me")).status()).toBe(401);
  await page.getByLabel("Work email").fill("unregistered@example.invalid");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    for (const [id, role, other] of [
      ["mentor", "tutor", "admin"],
      ["admin", "admin", "tutor"],
    ]) {
      const token = randomUUID();
      const email = id + "@example.invalid";
      const digest = createHash("sha256")
        .update(token + process.env.AUTH_SECRET)
        .digest("hex");
      await db.query(
        "INSERT INTO login_tokens(identifier,token,staff_id,expires) VALUES($1,$2,$3,now()+interval '5 minutes')",
        [email, digest, id],
      );
      const link =
        "/api/auth/callback/resend?" +
        new URLSearchParams({ token, email, callbackUrl: baseURL + "/staff" });
      const callback = await page.request.get(link, { maxRedirects: 0 });
      expect(callback.status()).toBe(302);
      expect(callback.headers()["referrer-policy"]).toBe("no-referrer");
      expect(callback.headers()["cache-control"]).toContain("no-store");
      await page.goto(callback.headers().location);
      await expect(page).toHaveURL(baseURL + "/" + role);
      expect((await page.request.get("/api/" + role + "/me")).status()).toBe(200);
      expect((await page.request.get("/api/" + other + "/me")).status()).toBe(403);
      const cookie = (await page.context().cookies()).find((c) => c.name.endsWith("session-token"));
      expect(cookie?.httpOnly).toBe(true);
      expect(cookie?.sameSite).toBe("Lax");
      expect(cookie?.path).toBe("/");
      const profile = await page.request.get("/api/" + role + "/me");
      expect(profile.headers()["cache-control"]).toContain("no-store");
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page).toHaveURL(/\/login$/);
      await page.goto(link);
      expect((await page.request.get("/api/" + role + "/me")).status()).toBe(401);
    }
  } finally {
    await db.end();
  }
});
