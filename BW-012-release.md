# Public enrollment release checks

## Before approval

- GitHub CI seeds its disposable Postgres service, builds with portals enabled and runs desktop and phone tests serially. The browser goes through the real application and database. Only the external providers are simulated. The test server refuses Vercel, remote databases and enabled real staff or payment delivery. Rerun the job to get a clean database.
- The separate Vercel workflow checks the deployed homepage and health endpoint. Its default run skips fixture tests. A successful smoke check alone is insufficient.
- On an isolated preview verify the Neon branch ID, the exact Turnstile hostname, a dedicated limiter, and a single approved PREVIEW_TEST_INBOX. Use synthetic names only. Confirm a normal request succeeds, a bot fails without a write and excess submissions return 429. Never flood a shared deployment.
- Check Resend delivery and mailbox rendering at narrow widths. Match E1 to the enrollment reference and frozen amount. Confirm one synthetic payment, then match E2 to that reference, amount and Manila date. Verify a single sent log row per recipient and type. Sign out and verify role denial.
- Before sending to families, verify the sender domain and DNS records in Resend. The onboarding sender only supports the account inbox. Use separate production credentials and enable delivery only after authorization.

## Evidence and limitations

All ten browser checks passed on a local production build. As a negative control, disabling FLAG_ADMIN_PORTAL caused the desktop staff test to fail at the expected login redirect and Playwright exited with code 1. The CI step propagates that failure. Never merge while the separate Vercel preview check is pending or failing.

If Neon reports a branch limit, review the exact preview names with the project owner before retiring any database. Retry deployment after freeing capacity and confirm the new deployment references the intended Git commit. Never skip the Neon check.

BW-007 and BW-011 used separate preview databases. The approved inbox received the request, sign-in link and payment confirmation. The payment preview used a synthetic copy of the same reference. Gmail showed one receipt of each kind. The plain-text payment receipt wrapped at narrow width in Resend. These checks did not exercise a production sender domain.

## Deployment and cleanup

Match the merged short SHA with GET /api/health and require both status and db to be ok. Check the homepage and expected flag behavior without submitting production records. Stop rollout on mismatch or unexpected portal exposure. Restore the last healthy deployment and keep additive schema changes in place.

Sign out of preview sessions. Remove test access and retire isolated preview resources with owner approval. Keep credentials out of artifacts and never seed or reset production. Do not reuse the preview sender or test identities for launch.
