import { expect, it, vi } from "vitest";
import { POST } from "@/app/challenge/route";

it("only accepts a successful staging challenge on its assigned host", async () => {
  const host = "brainworks-qc-stage.netlify.app";
  const request = (domain = host) =>
    new Request("https://" + host + "/challenge", {
      method: "POST",
      headers: { origin: "https://" + domain, "content-type": "application/x-www-form-urlencoded" },
      body: "cf-turnstile-response=fixture",
    });
  const verify = vi.fn();
  vi.stubGlobal("fetch", verify);
  vi.stubEnv("TURNSTILE_SECRET", "fixture");
  try {
    expect((await POST(request("example.org"))).status).toBe(403);
    expect(verify).not.toHaveBeenCalled();
    const valid = { success: true, hostname: host, action: "stage_check" };
    for (const change of [{ success: false }, { hostname: "other" }, { action: "enroll" }, {}]) {
      verify.mockResolvedValueOnce(Response.json({ ...valid, ...change }));
      expect((await POST(request())).status).toBe(Object.keys(change).length ? 403 : 200);
    }
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
