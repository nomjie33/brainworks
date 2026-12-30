import { afterEach, beforeEach, expect, it, vi } from "vitest";
import dispatch from "../../netlify/functions/assignment-emails.mjs";

const request = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", request);
  vi.stubEnv("ENABLE_ASSIGNMENT_EMAIL", "true");
  vi.stubEnv("CRON_SECRET", "local-fixture");
  vi.stubEnv("URL", "https://isolated.invalid");
  vi.stubEnv("AUTH_URL", "https://isolated.invalid");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  request.mockReset();
});

it("makes no requests when disabled or when the origins differ", async () => {
  vi.stubEnv("ENABLE_ASSIGNMENT_EMAIL", "false");
  await dispatch();
  vi.stubEnv("ENABLE_ASSIGNMENT_EMAIL", "true");
  vi.stubEnv("AUTH_URL", "https://elsewhere.invalid");
  await expect(dispatch()).rejects.toThrow("origin mismatch");
  expect(request).not.toHaveBeenCalled();
});

it("does not follow redirects and reports partial failures without replaying the batch", async () => {
  request.mockResolvedValueOnce(Response.json({ sent: 1, failed: 1 }));
  await expect(dispatch()).rejects.toThrow("retry queue");
  expect(request).toHaveBeenCalledTimes(1);
  expect(request.mock.calls[0][1].redirect).toBe("error");
});

it("rejects failed authentication and invalid counts", async () => {
  request.mockResolvedValueOnce(new Response(null, { status: 401 }));
  await expect(dispatch()).rejects.toThrow("401");
  request.mockResolvedValueOnce(Response.json({ sent: -1, failed: 0 }));
  await expect(dispatch()).rejects.toThrow("Invalid job response");
});

it("accepts a healthy empty queue", async () => {
  request.mockResolvedValueOnce(Response.json({ sent: 0, failed: 0 }));
  await expect(dispatch()).resolves.toBeUndefined();
});
