# Enrollment verification

Keep FLAG_PUBLIC_ENROLLMENT off until the database, rate limits, verification, mixed-rate policy, branch checks and payment instructions have been reviewed. The review page only quotes programs sharing the same configured rate. Mixed or missing rates are rejected until Q29 is settled.

Use dedicated preview credentials for NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for the submission limiter (five requests per IP per fixed minute). Build again when changing the public site key. The API fails closed on missing verification or limiter credentials.

Email is off by default. Only after separate approval, set EMAIL_FROM, RESEND_API_KEY and ENABLE_ENROLLMENT_EMAIL=true for an authorized sender and test inboxes. Check email_log for unsent rows. A duplicate submission key returns the original reference without resending. Delivery retries are separate work.

Run npm run test:integration on an isolated database. Tests replace outbound providers with mocks. For browser tests set TEST_ENROLLMENT_FIXTURES=true with a seeded local build and the enrollment flag on. The Playwright flow intercepts the submission and challenge for UI checks.
