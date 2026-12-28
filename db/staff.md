# Staff access

Apply migrations in an isolated database before enabling the staff portals. Register staff through an authorized workflow only. There is no self-registration. Use /login for both roles. Auth.js uses a 15-minute single-use link and an eight-hour database session. Email, role and active-state changes revoke outstanding links and sessions.

Set a unique AUTH_SECRET per environment and AUTH_URL to the canonical HTTPS origin. Configure RESEND_API_KEY and EMAIL_FROM with a verified sender. Only set ENABLE_STAFF_EMAIL=true after permission to send login mail. Keep FLAG_ADMIN_PORTAL and FLAG_TUTOR_PORTAL off until verified. Rate limits are five attempts per mailbox and 20 per source in 15 minutes. Check forwarding headers in the deployment before launch.

For a local rehearsal use a disposable PostgreSQL database, run npm run db:seed, and build with AUTH_URL and PLAYWRIGHT_BASE_URL set to the same http://localhost origin, a temporary AUTH_SECRET, both portal flags true, ENABLE_STAFF_EMAIL=false and LOCAL_AUTH_FIXTURES=true. Start the app on that origin and run npm run test:e2e with the same environment. The test supplies a random local fixture token directly to the database and exercises the real callback, cookie, role checks, logout and replay denial. Never enable this fixture on a shared deployment. Keep callback queries, session cookies and test artifacts out of logs and tickets.

