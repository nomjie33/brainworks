# Enrollment verification

Keep FLAG_PUBLIC_ENROLLMENT off until the database, rate limits, verification, branch checks and payment instructions have been reviewed. Q29 allows programs to share hours only at the same configured rate. Submit separate requests for different rates. Unpriced programs require help from the center.

Use dedicated preview credentials for NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for the submission limiter (five requests per IP per fixed minute). Build again when changing the public site key. The API fails closed on missing verification or limiter credentials.

Email is off by default. Only after separate approval, set EMAIL_FROM, RESEND_API_KEY and ENABLE_ENROLLMENT_EMAIL=true for an authorized sender and test inboxes. Check email_log for unsent rows. A duplicate submission key returns the original reference without resending. Delivery retries are separate work.

Run npm run test:integration on an isolated database. Tests replace outbound providers with mocks. For browser tests set TEST_ENROLLMENT_FIXTURES=true with a seeded local build and the enrollment flag on. The Playwright flow intercepts the submission and challenge for UI checks.

For a real local database write, use a seeded disposable PostgreSQL database on 127.0.0.1 and a local build with a dummy public Turnstile site key. Set LOCAL_RECEIPT_FIXTURES=true, TEST_ENROLLMENT_FIXTURES=true, FLAG_PUBLIC_ENROLLMENT=true, ENABLE_STAFF_EMAIL=false and ENABLE_PAYMENT_EMAIL=false in both shells. Start the app with `node --import ./tests/e2e/local-providers.mjs node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3431`. Set PLAYWRIGHT_BASE_URL=http://localhost:3431 and run `npx playwright test enrollment.spec.ts`. Only the external services are simulated. The test checks the saved reference and receipt and removes the unique synthetic enrollment. Never load this fixture on a hosted server.
