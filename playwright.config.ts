import { defineConfig, devices } from "@playwright/test";

// In CI, E2E runs against the Vercel preview URL (PLAYWRIGHT_BASE_URL). Locally it starts the dev server.
const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    extraHTTPHeaders: process.env.VERCEL_AUTOMATION_BYPASS_SECRET
      ? { "x-vercel-protection-bypass": process.env.VERCEL_AUTOMATION_BYPASS_SECRET }
      : undefined,
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : process.env.LOCAL_RECEIPT_FIXTURES === "true"
      ? {
          command:
            "node --import ./tests/e2e/local-providers.mjs ./node_modules/next/dist/bin/next start -H localhost",
          url: baseURL,
          reuseExistingServer: false,
          timeout: 120_000,
        }
      : { command: "npm run dev", url: baseURL, reuseExistingServer: true, timeout: 120_000 },
});
