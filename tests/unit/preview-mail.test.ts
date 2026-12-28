import { afterEach, expect, it, vi } from "vitest";
import { allowRecipient, mailSubject, receiptBody } from "@/server/services/preview-mail";
afterEach(() => {
  vi.unstubAllEnvs();
});
it("never sends mail from the Netlify hosting test, even with an approved inbox", () => {
  vi.stubEnv("BRAINWORKS_NETLIFY_TEST", "true");
  vi.stubEnv("PREVIEW_TEST_INBOX", "user@example.invalid");
  expect(allowRecipient("user@example.invalid")).toBe(false);
});
it("blocks preview mail without an exact test inbox and labels messages", () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("PREVIEW_TEST_INBOX", "");
  expect(allowRecipient("user@example.invalid")).toBe(false);
  vi.stubEnv("PREVIEW_TEST_INBOX", "User@example.invalid");
  expect(allowRecipient("user@example.invalid")).toBe(true);
  expect(allowRecipient("user@example.invalid.attacker.invalid")).toBe(false);
  expect(mailSubject("Receipt")).toBe("[TEST] Receipt");
  expect(receiptBody("Receipt")).toContain("no payment is due");
});
it("keeps normal production recipients and subjects", () => {
  vi.stubEnv("VERCEL_ENV", "production");
  expect(allowRecipient("other@example.invalid")).toBe(true);
  expect(mailSubject("Receipt")).toBe("Receipt");
  expect(receiptBody("Receipt")).toBe("Receipt");
});
