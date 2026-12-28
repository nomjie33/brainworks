import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.BRAINWORKS_NETLIFY_TEST === "true" && {
    env: {
      BRAINWORKS_NETLIFY_TEST: "true",
      BRAINWORKS_TEST_COMMIT: process.env.COMMIT_REF?.slice(0, 7) ?? "local",
    },
  }),
  turbopack: { root: process.cwd() },
  async headers() {
    return [
      {
        source: "/api/auth/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  silent: !process.env.CI,
  // Source maps are uploaded only when SENTRY_AUTH_TOKEN, SENTRY_ORG and SENTRY_PROJECT are set.
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
});
