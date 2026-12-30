// Netlify invokes this on published deploys. Delivery is opt-in.
export const config = { schedule: "@hourly" };
export default async function dispatch() {
  const { ENABLE_ASSIGNMENT_EMAIL, CRON_SECRET, URL: site, AUTH_URL } = process.env;
  if (ENABLE_ASSIGNMENT_EMAIL !== "true") return;
  if (!CRON_SECRET || !site || !AUTH_URL) throw new Error("Missing assignment job settings");
  const target = new URL("/api/cron/assignment-emails", site);
  if (target.protocol !== "https:" || target.origin !== new URL(AUTH_URL).origin)
    throw new Error("Assignment job origin mismatch");
  const response = await fetch(target, {
    headers: { Authorization: "Bearer " + CRON_SECRET },
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error("Assignment dispatch failed (" + response.status + ")");
  const { sent, failed } = await response.json();
  if (![sent, failed].every((n) => Number.isSafeInteger(n) && n >= 0))
    throw new Error("Invalid job response");
  console.info("Assignment notifications", { sent, failed });
  if (failed > 0) throw new Error("Assignment delivery failed. Check the retry queue.");
}
