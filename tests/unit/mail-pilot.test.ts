import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { sendMessage } from "@/server/services/mail";
const { smtp, send } = vi.hoisted(() => ({ smtp: vi.fn(), send: vi.fn() }));
vi.mock("brainworks-smtp", () => ({ createTransport: smtp }));
const message = { to: "fixture@gmail.com", subject: "[TEST] Demo", text: "Synthetic" };
beforeEach(() => {
  vi.stubEnv("MAIL_PROVIDER", "gmail-pilot");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("PREVIEW_TEST_INBOX", message.to);
  vi.stubEnv("GMAIL_APP_PASSWORD", "mock");
  vi.stubGlobal("fetch", vi.fn());
  smtp.mockReturnValue({ sendMail: send });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
it("uses TLS with only the dedicated Gmail sender", async () => {
  send.mockResolvedValue({ accepted: [message.to], messageId: "pilot" });
  expect(await sendMessage(message)).toBe("pilot");
  expect(smtp).toHaveBeenCalledWith(
    expect.objectContaining({ secure: true, port: 465, host: "smtp.gmail.com" }),
  );
  expect(send).toHaveBeenCalledWith({
    ...message,
    from: { name: "Brainworks", address: "brainworks.system@gmail.com" },
  });
  expect(fetch).not.toHaveBeenCalled();
});
it.each([
  ["VERCEL_ENV", "production"],
  ["VERCEL_ENV", "development"],
  ["GMAIL_APP_PASSWORD", ""],
  ["PREVIEW_TEST_INBOX", ""],
  ["PREVIEW_TEST_INBOX", "another@gmail.com"],
  ["MAIL_PROVIDER", "typo"],
])("blocks unsafe pilot settings %s %s", async (k, v) => {
  vi.stubEnv(k, v);
  expect(await sendMessage(message)).toBeNull();
  expect(smtp).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
