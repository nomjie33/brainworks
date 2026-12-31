import { expect, it, vi } from "vitest";
import { workflow } from "@/server/repositories/workflow-check";
it("runs the synthetic workflow with no live providers", async () => {
  vi.stubEnv("TURNSTILE_SECRET", "test");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.invalid");
  vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "fixture");
  vi.stubEnv("ENABLE_ENROLLMENT_EMAIL", "false");
  const counts = new Map<string, number>();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, options: RequestInit) => {
      if (url.includes("cloudflare"))
        return Response.json({
          success: true,
          action: "enroll",
          hostname: "brainworks-8tm8.netlify.app",
        });
      const key = JSON.parse(String(options.body))[3];
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return Response.json({ result: counts.get(key) });
    }),
  );
  try {
    const results = await workflow("mock", "192.0.2.1");
    console.log(results);
    expect(results.join(" ")).not.toContain("FAILED");
    expect(results.at(-1)).toBe("Temporary schema removed");
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
}, 30000);
