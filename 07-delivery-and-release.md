# 07: Delivery, Release and Rollback Runbook

How code reaches production, what must be configured, and what to do when a release goes wrong. Owner: DQ. Never write secret values in this file, in tickets or in screenshots — record only that a value is set.

## 1. Pipeline

| Stage | Trigger | Check (GitHub job name) | Required to merge |
|---|---|---|---|
| CI | Every PR, push to `main` | `Lint, type-check, unit, integration` (workflow `CI`) | Yes |
| Preview E2E | Every PR | `Playwright against Vercel preview` (workflow `E2E`) | Yes |
| Production smoke | Vercel reports a successful Production deployment | `Health smoke check` (workflow `Production smoke check`) | No (runs after merge; failure means roll back) |

The smoke check (`scripts/smoke-health.mjs`) passes only when `/api/health` returns JSON `{ "status": "ok", "db": "ok" }`. A 200 status alone is not trusted: Vercel's login page for protected deployments can also return 200 HTML.

Run it by hand: Actions → *Production smoke check* → *Run workflow* with a URL, or locally:

```bash
VERCEL_AUTOMATION_BYPASS_SECRET=... node scripts/smoke-health.mjs https://<deployment-host>
```

## 2. Configuration checklist (names only)

| Where | Name | Environments | Notes |
|---|---|---|---|
| GitHub → Settings → Secrets → Actions | `VERCEL_AUTOMATION_BYPASS_SECRET` | – | From Vercel → Project → Settings → Deployment Protection → Protection Bypass for Automation |
| Vercel → Project → Settings → Environment Variables | `DATABASE_URL` | Production, Preview | Injected by the Neon integration; Preview must point to a per-branch Neon database |
| Vercel | `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Production (Preview optional) | |
| Vercel | `SENTRY_ORG`, `SENTRY_PROJECT`, `SENTRY_AUTH_TOKEN` | Production | Source-map upload at build time |
| Vercel | `FLAG_PUBLIC_ENROLLMENT`, `FLAG_TUTOR_PORTAL`, `FLAG_ADMIN_PORTAL` | Per environment | Default `false`; turn on in Preview first |
| Later tickets | `RESEND_API_KEY`, `AUTH_SECRET`, `CRON_SECRET`, `TURNSTILE_SECRET` | Production, Preview | Add when the feature that needs them lands |

`.env*` files are git-ignored except `.env.example`. To confirm nothing leaked: `git log --all --name-only --format= | sort -u | grep -i env` should list only `.env.example`.

## 3. Branch protection for `main`

GitHub → Settings → Branches (or Rules → Rulesets) → `main`:

- Require a pull request before merging (1 approval).
- Require status checks to pass, and require branches to be up to date. Add `Lint, type-check, unit, integration` and `Playwright against Vercel preview`. The names only appear in the picker after each check has run once in the last week.
- Block force pushes and deletion.

## 4. Preview database isolation

With the Neon–Vercel integration, every preview deployment gets its own Neon branch named after the Git branch (e.g. `preview/BW-004-scheduling`).

To verify: open a PR, then in Neon → Branches confirm a branch for it exists, and in Vercel → the preview deployment → Environment Variables confirm its `DATABASE_URL` host differs from Production's. Seeds and migrations will run here once Prisma lands (BW-003): the preview build must run `prisma migrate deploy` and the seed, never against the Production branch. Seed data is synthetic only.

## 5. Rollback

1. **Decide.** The production smoke check failed, Sentry shows a new error spike, or a core flow is broken. Don't debug in production first.
2. **Roll back the app.** Vercel → Project → Deployments → the last good Production deployment → *Instant Rollback* (or `vercel rollback <deployment-url>`). This takes effect in seconds and doesn't rebuild.
3. **Verify.** Actions → *Production smoke check* → *Run workflow* with the production URL; it must pass. Open the landing page.
4. **Database.** Migrations are expand-then-contract, so the previous app version keeps working against the newer schema: don't roll the schema back. If data was damaged, restore with Neon point-in-time restore into a *new* branch, compare, then promote. Never overwrite production without a second person.
5. **Fix forward.** Revert the bad PR on `main` (normal PR, all checks). After it deploys and the smoke check passes, undo the Instant Rollback pin in Vercel so future deployments go live again.
6. **Record** what happened, the deployment IDs and the fix PR on the incident card.

## 6. Evidence for BW-002 QA

Attach to the card: one green PR run (CI + E2E links), the preview URL, a screenshot of the branch protection settings, a PR showing a deliberately failing check blocking merge (then reverted), a passing production smoke run, and a ticked copy of section 2 — no secret values.
