import { afterEach, expect, it, vi } from "vitest";
import dispatch, { config } from "../../netlify/functions/assignment-emails.mjs";
import { allowRecipient } from "../../src/server/services/preview-mail";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("calls only the authenticated site hourly with no redirects", async () => {
  const send = vi.fn(async () => Response.json({ sent: 0, failed: 0 }));
  vi.stubGlobal("fetch", send);
  expect(config.schedule).toBe("@hourly");
  vi.stubEnv("ENABLE_ASSIGNMENT_EMAIL", "false");
  await dispatch();
  expect(send).not.toHaveBeenCalled();
  vi.stubEnv("ENABLE_ASSIGNMENT_EMAIL", "true");
  vi.stubEnv("CRON_SECRET", "fixture");
  vi.stubEnv("URL", "https://test.invalid");
  vi.stubEnv("AUTH_URL", "https://different.invalid");
  await expect(dispatch()).rejects.toThrow("origin mismatch");
  expect(send).not.toHaveBeenCalled();
  vi.stubEnv("AUTH_URL", "https://test.invalid");
  await dispatch();
  expect(send).toHaveBeenCalledWith(
    new URL("https://test.invalid/api/cron/assignment-emails"),
    expect.objectContaining({ redirect: "error", headers: { Authorization: "Bearer fixture" } }),
  );
});
it("keeps a Netlify test site restricted even on its published branch", () => {
  vi.stubEnv("NETLIFY", "true");
  vi.stubEnv("CONTEXT", "production");
  vi.stubEnv("NETLIFY_LIVE_MAIL", "false");
  vi.stubEnv("PREVIEW_TEST_INBOX", "test@example.invalid");
  expect(allowRecipient("family@example.invalid")).toBe(false);
  expect(allowRecipient("test@example.invalid")).toBe(true);
});
