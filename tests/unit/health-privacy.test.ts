import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { once } from "node:events";
import { expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";

vi.mock("@/server/repositories/health.repository", () => ({
  pingDatabase: async () => {
    throw new Error("private-fixture");
  },
}));
vi.mock("@/lib/env", () => ({ getEnv: () => ({ VERCEL_GIT_COMMIT_SHA: "abcd123" }) }));

it("returns 503 without logging the database exception", async () => {
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/fixture");
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("private-fixture");
    expect(log).toHaveBeenCalledWith("Health check: database ping failed");
    expect(log).toHaveBeenCalledTimes(1);
  } finally {
    log.mockRestore();
    vi.unstubAllEnvs();
  }
});

it("keeps response details out of smoke logs and preserves exit status", async () => {
  let healthy = false;
  const server = createServer((_, res) => {
    res.writeHead(healthy ? 200 : 503, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({ status: healthy ? "ok" : "error", db: "ok", version: "private-fixture" }),
    );
  });
  server.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing server address");
    for (healthy of [false, true]) {
      const output = await new Promise<{ code: number | string; text: string }>((resolve) => {
        execFile(
          process.execPath,
          ["scripts/smoke-health.mjs", "http://127.0.0.1:" + address.port],
          { env: { ...process.env, SMOKE_ATTEMPTS: "1", VERCEL_AUTOMATION_BYPASS_SECRET: "" } },
          (error, stdout, stderr) => resolve({ code: error?.code ?? 0, text: stdout + stderr }),
        );
      });
      expect(output.code).toBe(healthy ? 0 : 1);
      expect(output.text).not.toContain("private-fixture");
      expect(output.text).toContain(healthy ? "Healthy" : "HTTP 503");
    }
  } finally {
    server.close();
  }
});
