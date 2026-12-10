#!/usr/bin/env node
// Release smoke check: GET <url>/api/health and fail unless it returns JSON { status: "ok", db: "ok" }.
//
// Usage: node scripts/smoke-health.mjs https://<deployment-host>
// Env:   VERCEL_AUTOMATION_BYPASS_SECRET  needed for deployments behind Vercel Authentication
//        SMOKE_ATTEMPTS (default 5), SMOKE_DELAY_MS (default 10000)
//
// A status code alone is not enough: Vercel's login page for protected deployments returns 200 HTML.

const baseUrl = process.argv[2] ?? process.env.SMOKE_URL;
if (!baseUrl) {
  console.error("Usage: node scripts/smoke-health.mjs <base-url>");
  process.exit(2);
}

const healthUrl = new URL("/api/health", baseUrl).toString();
const attempts = Number(process.env.SMOKE_ATTEMPTS ?? 5);
const delayMs = Number(process.env.SMOKE_DELAY_MS ?? 10_000);
const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
const headers = { accept: "application/json", "cache-control": "no-cache" };
if (bypass) headers["x-vercel-protection-bypass"] = bypass;

async function check() {
  const response = await fetch(healthUrl, {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    const hint = bypass ? "" : " (protected deployment? set VERCEL_AUTOMATION_BYPASS_SECRET)";
    return `expected JSON, got HTTP ${response.status} ${contentType || "no content-type"}${hint}`;
  }
  const body = await response.json();
  if (response.status === 401 && body?.error?.message === "Protected deployment") {
    return bypass
      ? "blocked by Vercel Authentication: VERCEL_AUTOMATION_BYPASS_SECRET is wrong for this project"
      : "blocked by Vercel Authentication: set VERCEL_AUTOMATION_BYPASS_SECRET";
  }
  if (response.status !== 200 || body.status !== "ok" || body.db !== "ok") {
    return `unhealthy: HTTP ${response.status} ${JSON.stringify(body)}`;
  }
  console.log(`Healthy: ${healthUrl} version=${body.version}`);
  return null;
}

for (let attempt = 1; attempt <= attempts; attempt++) {
  let problem;
  try {
    problem = await check();
  } catch (error) {
    problem = `request failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  if (problem === null) process.exit(0);
  console.error(`Attempt ${attempt}/${attempts}: ${healthUrl} ${problem}`);
  if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, delayMs));
}

console.error("Smoke check FAILED");
process.exit(1);
