import { test, expect, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { Client } from "pg";

test("wizard controls preserve guardian details and reject duplicate slots", async ({ page }) => {
  test.skip(process.env.TEST_ENROLLMENT_FIXTURES !== "true", "Requires isolated catalog fixtures");
  const response = await page.goto("/enroll");
  expect(response?.headers()).toMatchObject({
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-frame-options": "SAMEORIGIN",
    "permissions-policy": "camera=(), microphone=(), geolocation=()",
    "content-security-policy": expect.stringContaining("frame-ancestors 'self'"),
  });
  const field = (name: string) => page.getByLabel(name, { exact: true });
  const next = () => page.getByRole("button", { name: "Continue" }).click();
  const age = page.getByRole("combobox", { name: "Student age" });
  await age.selectOption({ label: "Under 18" });
  await expect(field("Guardian email")).toHaveJSProperty("required", true);
  await field("Guardian name").fill("Sample Guardian");
  await age.selectOption({ label: "18 or older" });
  await expect(field("Guardian name")).toHaveCount(0);
  await age.selectOption({ label: "Under 18" });
  await expect(field("Guardian name")).toHaveValue("Sample Guardian");
  for (const [name, value] of Object.entries({
    "First name": "Sample",
    "Last name": "Student",
    "Grade level": "7",
    "Student email": "sample@example.invalid",
    "Student phone": "0000000000",
    Relationship: "Parent",
    "Guardian phone": "0000000001",
    "Guardian email": "invalid",
  }))
    await field(name).fill(value);
  await page.getByRole("checkbox").check();
  await next();
  await expect(field("Guardian email")).toBeFocused();
  await field("Guardian email").fill("guardian@example.invalid");
  await next();
  await field("Algebra").check();
  await next();
  await field("Hours").fill("3");
  await field("Start date").fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  for (let i = 0; i < 2; i++) {
    await page.getByText("+ Add time slot").click();
    await page
      .getByRole("group", { name: "Slot 2" })
      .getByRole("combobox")
      .first()
      .selectOption("1");
    await next();
    await expect(page.locator("form [role=alert]")).toBeFocused();
    await page.getByRole("button", { name: "Remove slot 2" }).click();
    await expect(page.locator("form [role=alert]")).toHaveCount(0);
    await expect(page.getByRole("status")).toContainText("3 sessions");
  }
  await next();
  await expect(page.getByText(/Guardian · Sample Guardian/)).toBeVisible();
});
test("family enrollment from details through review and reference", async ({ page, baseURL }) => {
  test.skip(
    process.env.TEST_ENROLLMENT_FIXTURES !== "true",
    "Requires a seeded isolated database and enabled enrollment.",
  );
  const local = process.env.LOCAL_RECEIPT_FIXTURES === "true";
  const email = "fixture-" + randomUUID() + "@example.invalid";
  if (
    local &&
    (new URL(baseURL!).hostname !== "localhost" ||
      new URL(process.env.DATABASE_URL!).hostname !== "127.0.0.1")
  )
    throw Error("Local enrollment tests require loopback services");
  if (!local)
    await page.route("**/api/public/enrollments", (route) =>
      route.fulfill({ json: { referenceCode: "ENR-TEST" } }),
    );
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: "window.turnstile={render(el){const i=document.createElement('input');i.type='hidden';i.name='cf-turnstile-response';i.value='test';el.append(i);return 'mock'},remove(){}}",
    }),
  );
  await page.goto("/enroll");
  test.setTimeout(90000);
  const audit = async () => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect
      .soft(
        violations
          .filter((v) => v.impact === "serious" || v.impact === "critical")
          .map((v) => [v.id, v.nodes.map((n) => n.target)]),
      )
      .toEqual([]);
    expect
      .soft(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  };
  const reach = async (control: Locator) => {
    for (let i = 0; i < 40 && !(await control.evaluate((el) => el === document.activeElement)); i++)
      await page.keyboard.press("Tab");
    await expect(control).toBeFocused();
  };
  const pressButton = async (name: string) => {
    await reach(page.getByRole("button", { name, exact: true }));
    await page.keyboard.press("Enter");
  };
  const next = () => pressButton("Continue");
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await next();
  await expect(field("First name")).toBeFocused();
  await audit();
  for (const [name, value] of Object.entries({
    "First name": "Sample",
    "Last name": "Learner",
    "Student email": email,
    "Student phone": "0000000000",
    "Grade level": "10",
  })) {
    await reach(field(name));
    await page.keyboard.type(value);
  }
  const age = page.getByRole("combobox", { name: "Student age" });
  await reach(age);
  await page.keyboard.press("ArrowDown");
  await reach(page.getByRole("checkbox"));
  await page.keyboard.press("Space");
  await next();
  await expect(field("Guardian name")).toBeFocused();
  await reach(age);
  await page.keyboard.press("End");
  await next();
  // Continue is reused across steps. Wait for the wizard's scheduled focus change before tabbing.
  await expect(page.getByRole("heading", { name: "Choose your program" })).toBeFocused();
  await next();
  await expect(page.getByText("Select at least one program.")).toBeFocused();
  await audit();
  for (const subject of ["Algebra", "English"]) {
    await reach(field(subject));
    await page.keyboard.press("Space");
  }
  await next();
  await expect(page.getByRole("alert").filter({ hasText: "same hourly rate" })).toBeFocused();
  await reach(field("English"));
  await page.keyboard.press("Space");
  await next();
  await expect(page.getByRole("heading", { name: "Plan your sessions" })).toBeFocused();
  await reach(field("Hours"));
  await page.keyboard.type("2.5");
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  await reach(field("Start date"));
  if (test.info().project.name === "phone") await field("Start date").fill(date);
  else await page.keyboard.type(date.slice(5, 7) + date.slice(8) + date.slice(0, 4));
  await reach(page.getByRole("combobox", { name: "Repeat" }));
  await page.keyboard.press("End");
  await pressButton("+ Add time slot");
  await pressButton("Remove slot 2");
  await expect(page.getByRole("status")).toContainText("Shortened final session: 30 minutes");
  await audit();
  await next();
  await expect(page.getByText(/Algebra/)).toBeVisible();
  await audit();
  await pressButton("Back");
  await expect(page.getByRole("heading", { name: "Plan your sessions" })).toBeFocused();
  await expect(field("Hours")).toHaveValue("2.5");
  await next();
  await expect(page.getByRole("heading", { name: "Review your request" })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveCount(1);
  await pressButton("Submit request");
  if (!local) return expect(page.getByRole("status")).toContainText("ENR-TEST");
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const reference = page.getByRole("status").locator("strong");
    await expect(reference).toHaveText(/^ENR-[A-F0-9]{12}$/);
    const { rows } = await db.query(
      `
      SELECT reference_code,purchased_minutes,provider_id,attempts,sent_at IS NOT NULL AS sent
      FROM enrollments e JOIN students s ON e.student_id=s.id
      JOIN email_log l ON l.enrollment_id=e.id WHERE s.email=$1 AND l.recipient=$1`,
      [email],
    );
    expect(rows).toEqual([
      {
        reference_code: await reference.innerText(),
        purchased_minutes: 150,
        provider_id: "local-receipt",
        attempts: 1,
        sent: true,
      },
    ]);
  } finally {
    try {
      await db.query("BEGIN");
      await db.query("DELETE FROM email_log WHERE recipient=$1", [email]);
      await db.query(
        "DELETE FROM enrollments WHERE student_id IN (SELECT id FROM students WHERE email=$1)",
        [email],
      );
      await db.query("DELETE FROM students WHERE email=$1", [email]);
      await db.query("COMMIT");
    } finally {
      await db.end();
    }
  }
});
