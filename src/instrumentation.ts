import * as Sentry from "@sentry/nextjs";

export async function register() {
  // The isolated hosting smoke page has no database or monitoring credentials.
  if (process.env.BRAINWORKS_NETLIFY_TEST === "true" && !process.env.DATABASE_URL) return;
  // Fail fast at server start with a readable message if configuration is wrong.
  const { getEnv } = await import("@/lib/env");
  getEnv();

  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
  }
  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
