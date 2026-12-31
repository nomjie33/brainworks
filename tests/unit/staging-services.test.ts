import { expect, it, vi } from "vitest";
import { stagingChecks } from "@/server/services/staging";

const transport = vi.hoisted(() => ({
  verify: vi.fn().mockResolvedValue(true),
  close: vi.fn(),
  sendMail: vi.fn(),
}));
vi.mock("brainworks-smtp", () => ({ createTransport: () => transport }));

it("checks login and PING once without delivering mail or changing counters", async () => {
  vi.stubEnv("GMAIL_APP_PASSWORD", "fixture");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://fixture.upstash.io");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  const request = vi.fn().mockResolvedValue(Response.json({ result: "PONG" }));
  vi.stubGlobal("fetch", request);
  try {
    expect(await stagingChecks()).toEqual([true, true]);
    await stagingChecks();
    expect(transport.sendMail).not.toHaveBeenCalled();
    expect(transport.verify).toHaveBeenCalledTimes(1);
    expect(transport.close).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][1].body).toBe('["PING"]');
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
