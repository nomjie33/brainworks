# Database setup (PostgreSQL 15+)

Use a direct connection to an isolated local database. Set DATABASE_URL in the process and run `npm run db:migrate`. Run `npm run db:seed` for synthetic development records. It also applies pending migrations. The CLI does not load .env.local. For a disposable Neon preview, verify its endpoint against the Neon branch list, ensure it differs from production, and explicitly set ISOLATED_PREVIEW_HOST to that exact hostname before seeding. Never seed a shared or production database.

Run `npm run test:integration` with permission to create temporary schemas. Each database test suite uses a unique schema and removes it after the run. Preview verification should include repeating migration and seed, checking the public catalog, and recording the deployment and branch on #4.

Use immutable numbered SQL files. Migration and seed execute under one advisory lock and transaction. Failed runs roll back. For a successful deployment, roll the application back first and leave the additive schema intact. Repair with a new forward migration. Rehearse destructive changes on a restored branch before any production cutover.

Use READ COMMITTED. Lock the enrollment before booking, then lock the branch for an in-person session and recheck capacity. Cancel superseded sessions before inserting replacements. Available minutes deduct scheduled time and only the charged part of cancellations. Check active tutor and offering eligibility inside the same transaction. Preserve historic references when deactivating records.
