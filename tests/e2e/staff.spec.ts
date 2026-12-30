import { test, expect } from "@playwright/test";
import { randomUUID, createHash } from "node:crypto";
import { Client } from "pg";
import AxeBuilder from "@axe-core/playwright";
import { readdirSync, readFileSync } from "node:fs";
import { join, sep } from "node:path";
import type { APIRequestContext } from "@playwright/test";

// Discover handlers so a newly added staff route also runs through the denial checks.
async function checkDenied(
  request: APIRequestContext,
  baseURL: string,
  role: string,
  expected: 401 | 403,
) {
  const root = join(process.cwd(), "src", "app", "api", role);
  let count = 0;
  for (const file of readdirSync(root, { recursive: true, encoding: "utf8" }).filter((f) =>
    f.endsWith("route.ts"),
  )) {
    const source = readFileSync(join(root, file), "utf8");
    const path = file
      .split(sep)
      .slice(0, -1)
      .map((p) => (p === "[id]" ? "missing-fixture" : p))
      .join("/");
    const methods = [
      ...source.matchAll(
        /export\s+(?:(?:async\s+)?function|const|\{\s*\w+\s+as)\s+(GET|POST|PATCH|DELETE|PUT)\b/g,
      ),
    ];
    expect(methods.length, file).toBeGreaterThan(0);
    for (const [, method] of methods) {
      const url = "/api/" + role + "/" + path;
      const result = await request.fetch(url, {
        method,
        headers: { origin: baseURL },
        maxRedirects: 0,
        ...(method === "GET" ? {} : { data: {} }),
      });
      expect(result.status(), method + " " + url).toBe(expected);
      count++;
    }
  }
  console.log(role, expected, count, "protected operations");
}
test("local staff callback, role checks, logout and replay denial", async ({ page, baseURL }) => {
  test.setTimeout(90000);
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
  await checkDenied(page.request, baseURL, "admin", 401);
  await checkDenied(page.request, baseURL, "tutor", 401);
  await page.getByLabel("Work email").fill("unregistered@example.invalid");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  let handover = "";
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
      await checkDenied(page.request, baseURL, other, 403);
      if (role === "tutor") {
        for (const path of [
          "enrollments",
          "offerings",
          "settings",
          "branches",
          "tutors",
          "offering-categories",
        ]) {
          expect((await page.request.get("/api/admin/" + path)).status()).toBe(403);
        }
        await page.goto("/admin");
        await expect(page.getByLabel("Student or reference")).toHaveCount(0);
        await page.goto("/tutor");
        const ids = [randomUUID(), randomUUID()];
        await db.query(
          "INSERT INTO staff(id,name,email,role) VALUES('rival','Other Tutor','rival@example.invalid','TUTOR') ON CONFLICT DO NOTHING",
        );
        for (const [index, key] of ids.entries()) {
          await db.query(
            `INSERT INTO enrollments(id,reference_code,student_id,delivery_mode,purchased_minutes,cadence,start_date,status,preferred_tutor_id,payment_confirmed_at)
          VALUES($1,$1,'learner','ONLINE',120,'WEEKLY',current_date+7,'PAYMENT_CONFIRMED',$2,now())`,
            [key, index === 0 ? "mentor" : "rival"],
          );
          await db.query("INSERT INTO enrollment_offerings VALUES ($1,'math')", [key]);
          await db.query(
            "INSERT INTO slots(enrollment_id,day_of_week,start_minute,end_minute) VALUES($1,1,600,660)",
            [key],
          );
        }
        const poolPage = await page.goto("/tutor/pool");
        expect(await poolPage!.text()).not.toContain("student@example.invalid");
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        await expect(page.getByText("student@example.invalid", { exact: false })).toHaveCount(0);
        const first = page.getByRole("button", { name: /Requested you/ });
        await first.focus();
        await page.keyboard.press("Enter");
        await expect(page.getByRole("dialog")).toContainText("student@example.invalid");
        expect(
          await page.getByRole("dialog").evaluate((el) => el.scrollWidth <= el.clientWidth),
        ).toBe(true);
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await first.press("Enter");
        await page.getByRole("button", { name: "Accept student" }).click();
        await page.getByRole("button", { name: "Confirm acceptance" }).click();
        await expect(page.getByText("No students have requested you yet.")).toBeVisible();
        await expect(page.getByText("Sample Learner", { exact: true }).first()).toBeVisible();
        await page.getByRole("button", { name: /Prefers: Other Tutor/ }).click();
        await page.getByRole("button", { name: "Accept student" }).click();
        await db.query(
          "UPDATE enrollments SET status='ASSIGNED', assigned_at=now(), tutor_id='rival' WHERE id=$1",
          [ids[1]],
        );
        await page.getByRole("button", { name: "Confirm acceptance" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.getByRole("status")).toContainText("another tutor");
        await expect(page.getByText("No other requests available.")).toBeVisible();
        const calendar = await page.context().newPage();
        try {
          const base = Date.parse("2030-01-07T01:59:30Z");
          await calendar.clock.install({ time: base });
          let cancelled = false;
          await calendar.route("**/api/tutor/sessions**", async (route) => {
            const url = new URL(route.request().url());
            if (route.request().method() === "DELETE") {
              expect(url.pathname).toBe("/api/tutor/sessions/one");
              cancelled = true;
              return route.fulfill({ json: { chargedMinutes: 0 } });
            }
            const items = ["one", "two"].map((id) => ({
              id,
              student: id === "one" ? "Demo One" : "Demo Two",
              lesson: "Algebra",
              startsAt: "2030-01-07T02:00:00Z",
              endsAt: "2030-01-07T03:00:00Z",
              cancelledAt: id === "one" && cancelled ? "2030-01-07T02:01:00Z" : null,
              chargedMinutes: 0,
              branch: null,
            }));
            return route.fulfill({
              json:
                url.searchParams.get("weekStart") === "2030-01-07"
                  ? items.filter(
                      (x) => !x.cancelledAt || url.searchParams.get("includeCancelled") === "true",
                    )
                  : [],
            });
          });
          await calendar.goto("/tutor/calendar");
          const button = (name: string | RegExp) => calendar.getByRole("button", { name });
          await button("Today").click();
          const one = button(/Demo One/);
          await expect(one).toContainText("10:00 AM");
          await expect(one).toContainText("UPCOMING");
          await calendar.clock.fastForward(60000);
          await expect(one).toContainText("ONGOING");
          for (const width of [390, 768, 1280]) {
            await calendar.setViewportSize({ width, height: 900 });
            await expect(one).toBeVisible();
            await expect(button(/Demo Two/)).toBeVisible();
            const left = await one.boundingBox();
            const right = await button(/Demo Two/).boundingBox();
            expect(left!.x + left!.width).toBeLessThanOrEqual(right!.x);
            if (process.env.CALENDAR_QA === "true")
              await calendar.screenshot({ path: "../calendar-" + width + ".png", fullPage: true });
            expect(
              await calendar.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
            ).toBe(true);
          }
          await button("Next week").click();
          await expect(one).toHaveCount(0);
          await button("Previous week").click();
          await one.press("Enter");
          await expect(calendar.getByRole("dialog")).toContainText("Algebra");
          const { violations } = await new AxeBuilder({ page: calendar }).analyze();
          expect(
            violations
              .filter((v) => v.impact === "serious" || v.impact === "critical")
              .map((v) => v.id),
          ).toEqual([]);
          await button("Confirm cancellation").click();
          await expect(one).toHaveCount(0);
          await calendar.getByLabel("Show cancelled").check();
          await expect(one).toContainText("CANCELLED");
          await calendar.clock.fastForward(3600000);
          await expect(button(/Demo Two/)).toContainText("COMPLETED");
        } finally {
          await calendar.close();
          await page.clock.setSystemTime(new Date());
        }
        await page.getByRole("link", { name: "My students" }).click();
        const student = page.locator(`[data-enrollment="${ids[0]}"]`);
        await expect(student).toContainText("No paid hours available");
        await student.getByRole("button", { name: "Student details" }).click();
        await expect(page.getByRole("dialog")).toContainText("student@example.invalid");
        await page.keyboard.press("Escape");
        const original = (
          await db.query(
            "SELECT id, (starts_at AT TIME ZONE 'Asia/Manila')::date::text AS monday FROM sessions WHERE enrollment_id=$1 ORDER BY starts_at",
            [ids[0]],
          )
        ).rows;
        const monday = original[0].monday;
        const dialog = page.getByRole("dialog");
        const openBooking = async () => {
          await page.goto("/tutor/calendar");
          await page.getByRole("button", { name: "Add session", exact: true }).press("Enter");
          await dialog
            .getByRole("combobox", { name: "Student", exact: true })
            .selectOption(ids[0], { timeout: 8000 });
        };
        await openBooking();
        await dialog.getByLabel("Booking type").selectOption("repeat");
        await dialog.getByLabel("Effective from").fill(monday);
        await dialog
          .getByRole("combobox", { name: "From", exact: true })
          .selectOption("720", { timeout: 8000 });
        await dialog
          .getByRole("combobox", { name: "To", exact: true })
          .selectOption("780", { timeout: 8000 });
        await dialog.getByRole("button", { name: "Replace future sessions" }).click();
        await expect(
          page.getByRole("button", { name: /Sample Learner.*12:00 PM/ }).first(),
        ).toBeVisible();
        await page.goto("/tutor/students");
        const events = await (
          await page.request.get("/api/tutor/sessions?weekStart=" + monday)
        ).json();
        expect(
          events.filter((event: { enrollmentId: string }) => event.enrollmentId === ids[0]),
        ).toMatchObject([{ startsAt: monday + "T04:00:00.000Z" }]);
        const sessions = await db.query(
          "SELECT id FROM sessions WHERE enrollment_id=$1 ORDER BY starts_at",
          [ids[0]],
        );
        const removed = await page.request.delete("/api/tutor/sessions/" + sessions.rows[0].id, {
          headers: { origin: baseURL },
        });
        expect(removed.status()).toBe(200);
        await page.getByRole("button", { name: "Refresh" }).click();
        await expect(
          student.locator("div").filter({ hasText: "Available" }).locator("dd"),
        ).toHaveText("1 h");
        const fullRoom = randomUUID();
        await db.query(
          "INSERT INTO branches(id,name,address,capacity) VALUES($1,'Busy center','Sample avenue',1)",
          [fullRoom],
        );
        await db.query(
          "UPDATE sessions SET branch_id=$1,delivery_mode='IN_PERSON',starts_at=$2::timestamptz,ends_at=$2::timestamptz+interval '30 minutes' WHERE id='future'",
          [fullRoom, monday + "T06:00Z"],
        );
        await openBooking();
        await dialog.getByLabel("Session date").fill(monday);
        await dialog.getByLabel("Start time").selectOption("14:00");
        await dialog.getByLabel("End time").selectOption("16:00");
        await dialog.getByLabel("Lesson").fill("Practice");
        const submitBooking = dialog.getByRole("button", { name: "Book session" });
        await submitBooking.click();
        await expect(dialog.getByRole("alert")).toContainText("Not enough paid hours");
        const size = page.viewportSize()!;
        await page.setViewportSize({ width: 768, height: 1024 });
        expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        const bookingAudit = await new AxeBuilder({ page }).include("dialog[open]").analyze();
        expect(
          bookingAudit.violations
            .filter((v) => v.impact === "serious" || v.impact === "critical")
            .map((v) => v.id),
        ).toEqual([]);
        await page.setViewportSize(size);
        await dialog.getByLabel("End time").selectOption("15:00");
        expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await dialog.getByLabel("Delivery").selectOption("room");
        await dialog.getByLabel("Branch").selectOption(fullRoom);
        await submitBooking.click();
        await expect(dialog.getByRole("alert")).toContainText("Choose another time or branch");
        await dialog.getByLabel("Delivery").selectOption("online");
        await submitBooking.click();
        await expect(page.getByRole("button", { name: /Practice.*Make-up/ })).toBeVisible();
        await page.goto("/tutor/students");
        const updated = await (
          await page.request.get("/api/tutor/sessions?weekStart=" + monday)
        ).json();
        const matches = updated.filter(
          (row: { enrollmentId: string }) => row.enrollmentId === ids[0],
        );
        expect(matches).toMatchObject([{ lesson: "Practice", source: "MAKEUP" }]);
        const saved = matches[0];
        await page.getByRole("button", { name: "Refresh" }).click();
        await expect(student).toContainText("No paid hours available");
        expect(
          (
            await page.request.delete("/api/tutor/sessions/" + saved.id, {
              headers: { origin: baseURL },
            })
          ).status(),
        ).toBe(200);
        await db.query(
          "UPDATE sessions SET starts_at=now()-interval '3 hours', ends_at=now()-interval '1 hour' WHERE id=$1",
          [sessions.rows[1].id],
        );
        await page.getByRole("button", { name: "Past students" }).click();
        await expect(student).toContainText("No upcoming session");
        await expect(
          student.locator("div").filter({ hasText: "Completed" }).locator("dd"),
        ).toHaveText("2 h");
        const location = randomUUID();
        await db.query(
          "INSERT INTO branches(id,name,address,capacity) VALUES($1,'Fixture room','Sample avenue',1)",
          [location],
        );
        for (const expected of [200, 409]) {
          const booking = randomUUID();
          await db.query(
            `INSERT INTO enrollments(id,reference_code,student_id,delivery_mode,branch_id,purchased_minutes,cadence,start_date,status,payment_confirmed_at)
          VALUES($1,$1,'learner','IN_PERSON',$2,60,'WEEKLY',current_date+7,'PAYMENT_CONFIRMED',now())`,
            [booking, location],
          );
          await db.query("INSERT INTO enrollment_offerings VALUES($1,'math')", [booking]);
          await db.query(
            "INSERT INTO slots(enrollment_id,day_of_week,start_minute,end_minute) VALUES($1,1,600,660)",
            [booking],
          );
          const response = await page.request.post("/api/tutor/pool/" + booking + "/accept", {
            headers: { origin: baseURL },
          });
          expect(response.status()).toBe(expected);
          if (expected === 200) handover = booking;
          if (expected === 409) {
            expect((await response.json()).error.code).toBe("BRANCH_FULL");
            await db.query("UPDATE enrollments SET status='CANCELLED' WHERE id=$1", [booking]);
          }
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        await page.goto("/tutor/students");
        const release = page.locator(`[data-enrollment="${handover}"]`);
        await release.getByText("Request release").click();
        await release.getByLabel("Reason for admin review").fill("Demo handover");
        await release.getByRole("button", { name: "Send request" }).click();
        await expect(release).toContainText("PENDING");
        await page.goto("/tutor");
      }
      if (role === "admin") {
        await page.getByText("Release requests", { exact: true }).click();
        const decision = page.locator("section").filter({ hasText: handover }).last();
        page.once("dialog", (d) => d.accept());
        await decision.getByRole("button", { name: "Approve release" }).click();
        await expect(decision).toContainText("APPROVED");
        expect(
          (await db.query("SELECT status,tutor_id FROM enrollments WHERE id=$1", [handover]))
            .rows[0],
        ).toEqual({ status: "PAYMENT_CONFIRMED", tutor_id: null });
        await db.query("UPDATE enrollments SET status='CANCELLED' WHERE id=$1", [handover]);
        await page.goto("/admin");
        const key = randomUUID();
        await db.query(
          "INSERT INTO enrollments(id,reference_code,student_id,delivery_mode,purchased_minutes,cadence,start_date) VALUES($1,$1,'learner','ONLINE',120,'WEEKLY',current_date)",
          [key],
        );
        await page.getByLabel("Student or reference").fill(key);
        const search = page.getByRole("button", { name: "Search" });
        await page.keyboard.press("Tab");
        await expect(page.getByRole("combobox", { name: "Status" })).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(search).toBeFocused();
        await page.keyboard.press("Enter");
        await expect(page.getByText(key, { exact: false })).toBeVisible();
        const filter = page.getByRole("combobox", { name: "Status" });
        await filter.selectOption("PAYMENT_CONFIRMED");
        await search.click();
        await expect(page.getByText(/No matching enrollments/)).toBeVisible();
        await filter.selectOption("");
        await search.click();
        await page.getByText("Record payment").click();
        const viewport = page.viewportSize()!;
        for (const width of [viewport.width, 768, 1280]) {
          await page.setViewportSize({ width, height: 900 });
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          ).toBe(true);
        }
        await page.setViewportSize(viewport);
        await page.getByLabel("Amount received (PHP)").fill("451.25");
        await page.getByLabel("Method").fill("Test transfer");
        await page.getByLabel("Payment reference").fill("TEST");
        await page.getByLabel("Payment date (Asia/Manila)").fill("2099-01-01");
        await page.getByRole("button", { name: "Confirm payment" }).click();
        await expect(page.getByText("Enter a valid payment date up to today.")).toBeVisible();
        await page.getByLabel("Payment date (Asia/Manila)").fill("2025-01-01");
        await page.getByRole("button", { name: "Confirm payment" }).click();
        await expect(page.locator("article strong")).toHaveText("PAYMENT CONFIRMED");
        await page.reload();
        await expect(page.getByText(/Paid PHP 451.25/)).toBeVisible();
        if (process.env.LOCAL_RECEIPT_FIXTURES === "true") {
          const result = await db.query(
            `SELECT recipient, attempts, provider_id, sent_at IS NOT NULL AS sent
             FROM email_log WHERE enrollment_id=$1 AND type='PAYMENT_CONFIRMED'`,
            [key],
          );
          expect(result.rows).toEqual([
            {
              recipient: "student@example.invalid",
              attempts: 1,
              provider_id: "local-payment",
              sent: true,
            },
          ]);
        }
        await page.getByRole("link", { name: "Rates & payment" }).click();
        for (const [zone, open, close] of [
          ["Asia/Tokyo", "480", "1080"],
          ["Asia/Manila", "360", "1440"],
        ]) {
          await page.getByLabel("Time zone").selectOption(zone);
          await page.getByLabel("Opening time").selectOption(open);
          await page.getByLabel("Closing time").selectOption(close);
          const online = page.getByLabel(/Allow online lessons 24 hours/);
          await online.setChecked(open === "480");
          page.once("dialog", (d) => d.accept());
          await page.getByRole("button", { name: "Save center hours" }).click();
          await expect(page.getByText("Center settings saved.")).toBeVisible();
          await page.reload();
          await expect(page.getByLabel("Time zone")).toHaveValue(zone);
          await expect(page.getByLabel("Opening time")).toHaveValue(open);
          await expect(page.getByLabel("Closing time")).toHaveValue(close);
          await expect(online).toBeChecked({ checked: open === "480" });
        }
        await page.getByLabel("Instructions shown to families").fill("Test only");
        await page.getByRole("button", { name: "Save instructions" }).click();
        await expect(page.getByText("Saved", { exact: true })).toBeVisible();
        const card = page.locator("article").filter({ hasText: "Algebra" });
        await card.getByRole("spinbutton").fill("511.25");
        await card.getByRole("button").click();
        await expect(card.getByText("Saved")).toBeVisible();
        await page.reload();
        await expect(card.getByRole("spinbutton")).toHaveValue("511.25");
        await expect(page.getByLabel("Instructions shown to families")).toHaveValue("Test only");
        await page.getByRole("link", { name: "Branches" }).click();
        const create = page.getByRole("form", { name: "New branch" });
        await create.getByLabel("Branch name").fill(key);
        await create.getByLabel("Address").fill("Test avenue");
        await create.getByLabel("Capacity").fill("2");
        await create.getByRole("button").click();
        const edit = page.getByRole("form", { name: key });
        await edit.getByLabel("Booking status").selectOption("no");
        await edit.getByLabel("Capacity").fill("3");
        await edit.getByRole("button").click();
        await expect(edit.getByRole("status")).toHaveText("Saved");
        await page.reload();
        await expect(edit.getByLabel("Booking status")).toHaveValue("no");
        await expect(edit.getByLabel("Capacity")).toHaveValue("3");
        await page.getByRole("link", { name: "Tutors & programs" }).click();
        for (const kind of ["Tutor", "Program"]) {
          if (kind === "Program")
            await page.getByRole("button", { name: "Programs", exact: true }).click();
          const add = page.getByRole("form", { name: "New " + kind.toLowerCase() });
          const label = kind + " " + key;
          await add.getByLabel(kind + " name").fill(label);
          if (kind === "Tutor") await add.getByLabel("Work email").fill(key + "@example.invalid");
          else {
            await add.getByLabel("Category").selectOption("cet");
            await add.getByLabel("Hourly rate").fill("500");
          }
          await add.getByRole("button").press("Enter");
          const row = page.getByRole("form", { name: label });
          await row.getByLabel("Availability").selectOption("no");
          page.once("dialog", (d) => d.accept());
          await row.getByRole("button").click();
          await expect(row.getByRole("status")).toHaveText("Saved");
          const list = await page.request.get(
            "/api/admin/" + (kind === "Tutor" ? "tutors" : "offerings"),
          );
          expect(Object.values(await list.json())[0]).toContainEqual(
            expect.objectContaining({ name: label, active: false }),
          );
        }
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        await db.query("UPDATE enrollments SET status='CANCELLED' WHERE id=$1", [key]);
      }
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
