import { test, expect } from "@playwright/test";
test("family enrollment from details through review with simulated submission", async ({
  page,
}) => {
  test.skip(
    process.env.TEST_ENROLLMENT_FIXTURES !== "true",
    "Requires a seeded isolated database and enabled enrollment.",
  );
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
  const next = () => page.getByRole("button", { name: "Continue" }).click();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await next();
  await expect(field("First name")).toBeFocused();
  for (const [name, value] of Object.entries({
    "First name": "Sample",
    "Last name": "Learner",
    "Student email": "sample@example.invalid",
    "Student phone": "0000000000",
    "Grade level": "10",
  }))
    await field(name).fill(value);
  await page.getByRole("combobox", { name: "Student age" }).selectOption({ label: "Under 18" });
  await page.getByRole("checkbox").check();
  await next();
  await expect(field("Guardian name")).toBeFocused();
  await page.getByRole("combobox", { name: "Student age" }).selectOption({ label: "18 or older" });
  await next();
  await next();
  await expect(page.getByText("Select at least one program.")).toBeFocused();
  await field("Algebra").check();
  await field("English").check();
  await next();
  await field("Hours").fill("2.5");
  await field("Start date").fill(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  await page.getByText("+ Add time slot").click();
  await page.getByRole("button", { name: "Remove slot 2" }).click();
  await page.getByRole("combobox", { name: "Repeat" }).selectOption("BIWEEKLY");
  await expect(page.getByRole("status")).toContainText("Shortened final session: 30 minutes");
  await next();
  await expect(page.getByText(/Algebra, English/)).toBeVisible();
  await page.getByRole("button", { name: "Back" }).click();
  await expect(field("Hours")).toHaveValue("2.5");
  await next();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await expect(page.locator('input[name="cf-turnstile-response"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Submit request" }).click();
  await expect(page.getByRole("status")).toContainText("ENR-TEST");
});
