import { test, expect, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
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
    "Student email": "sample@example.invalid",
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
  await next();
  await expect(page.getByText("Select at least one program.")).toBeFocused();
  await audit();
  for (const subject of ["Algebra", "English"]) {
    await reach(field(subject));
    await page.keyboard.press("Space");
  }
  await next();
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
  await expect(page.getByText(/Algebra, English/)).toBeVisible();
  await audit();
  await pressButton("Back");
  await expect(field("Hours")).toHaveValue("2.5");
  await next();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await pressButton("Submit request");
  await expect(page.getByRole("status")).toContainText("ENR-TEST");
});
