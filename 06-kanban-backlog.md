# Brainworks: Kanban Backlog

This is the implementation backlog for the four-person team. Create one Kanban card per `BW-` item, copy its checklist into the card, and keep the acceptance criteria and QA evidence with the ticket. Items describe work still outstanding after the workspace audit; they are not a claim that the planning documents are already implemented.

## Workspace audit (6 December 2026)

**Current state:** day-one foundation, not a feature-complete tutoring system. The app currently renders a “Tutoring enrollment is coming soon” page. There is no enrollment, tutor, or admin product workflow implemented.

**Already present — do not create duplicate tickets for these:**

- Next.js/TypeScript/Tailwind project scaffold and starter landing page.
- `GET /api/health`, a PostgreSQL connectivity check, and database connection handling.
- Zod-based environment validation and default-off feature flag parsing.
- ESLint layer-boundary rules and tests for those rules.
- Local Postgres Docker Compose configuration.
- Vitest and Playwright configuration, starter unit/integration/E2E tests, and package scripts.
- GitHub Actions CI and preview-E2E workflow files; Sentry instrumentation/configuration files.
- The six planning documents (`00`–`05`).

**Not verified as complete:** successful CI/preview runs, branch protection, Neon/Vercel integrations, production environment variables, real email/domain setup, and production monitoring. Tickets below ask the team to finish and verify these rather than recreate existing scaffold/configuration.

**Files audited:** authored files under `src/`, `tests/`, `.github/workflows/`, root project configuration, and the planning docs. `.env.local` was intentionally not opened. The worktree was clean during the audit.

## Team ownership

| Board label | Owner | Primary responsibility |
|---|---|---|
| `BE1` | Backend developer 1 | Enrollment, scheduling domain, hours, email and assignment workflows |
| `BE2` | Backend developer 2 | Data model, auth, admin, tutor/session APIs, audit and capacity |
| `FE` | Front-end developer | Family enrollment, admin and tutor user interfaces |
| `DQ` | QA/DevOps | Test strategy, environments, CI/release, E2E, manual QA and launch |

The named owner is accountable for delivery, not the only contributor. Backend owners write unit/integration tests; FE owns component/UI tests; DQ owns the release checks and coordinates E2E/UAT.

## Suggested Kanban columns

`Backlog` → `Ready` → `In Progress` → `Code Review` → `QA` → `Done`, with `Blocked` available from every active column. Do not mark a feature `Done` merely because it merged: use the card's acceptance criteria and QA checklist.

**Ready:** scope and dependencies are understood, API contract is available where needed, product decisions affecting implementation are recorded, and test data/environment are identified.

**QA:** implementation is merged to the preview build; the ticket links the relevant commit/preview and automated test run; migrations and seed data needed to test it are available.

**Done:** acceptance criteria pass, required automated checks are green, manual checks are recorded, and any user-facing or operational documentation is updated.

## Copyable card template

```markdown
## [BW-###] Short imperative title
- **Type:** [ ] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P0 / P1 / P2
- **Phase:** Foundation / Sprint 1 / Sprint 2 / Sprint 3 / Sprint 4 / Launch
- **Owner:** BE1 / BE2 / FE / DQ
- **Collaborators:** ...
- **Depends on:** BW-###, or None
- **Status:** Backlog

### User/business outcome
As a ..., I need ..., so that ...

### Scope
- ...

### Acceptance criteria
- [ ] ...
- [ ] ...

### QA — pass only when
- [ ] Automated: unit ...
- [ ] Automated: integration/API ...
- [ ] Automated: E2E ...
- [ ] Manual: ...
- [ ] Evidence attached: test run, preview/build, screenshots or approved exception.

### Notes / decision links
- ...
```

Use the most relevant type (usually one); use `Bug` for a regression or incorrect existing behavior, `Spike` for bounded investigation with a concrete decision/deliverable, and `Tech debt` for internal work that changes no intended user behavior. Do not create a “bug” ticket to represent a feature that has not been built.

## Definition of QA pass

For each ticket, DQ verifies the ticket's exact acceptance criteria—not just that the page loads—and records the result on the card.

- **Automated:** focused tests pass; unit tests cover domain/validation rules, integration tests cover persistence/transactions/auth, and E2E tests cover important user journeys. Not every ticket needs all three; the card states which apply.
- **Regression:** `npm run lint`, `npm run format:check`, `npm run typecheck`, `npm run test:unit`, and `npm run test:integration` pass in CI. Run `npm run test:e2e` for changed end-to-end flows and the PR preview workflow for release candidates.
- **Manual UI:** verify the relevant role and permissions, loading/empty/error/success states, keyboard operation and visible validation; check mobile for family enrollment and phone/tablet/desktop for tutor/admin workflows where applicable.
- **Data and time:** use deterministic seeded data and an injected/fake clock for schedule, status, cancellation, and email timing tests. Check center-local time (Philippines, UTC+08:00), including dates around midnight.
- **Evidence:** link the CI run and preview, record the tester/date and pass/fail, and attach screenshots or a concise repro for any failure. A known failure is not a pass; fix it or record an explicit product-approved waiver with owner and follow-up ticket.

## Product decisions to carry into implementation

These are the latest answers in `05-open-questions.md` and take precedence over conflicting older milestone examples:

- The tutor pool contains **payment-confirmed, unassigned** enrollments only; any tutor may accept regardless of preferred tutor, first come first served.
- E2 payment confirmation email is wanted. E3 goes out once the enrollment is paid for at least 3 calendar days **and** assigned; if assignment is later, send on the next hourly run. E4 alerts admin when still unassigned at day 3.
- Do **not** permit sessions to consume more than the student's available paid hours. Do not create an over-hours exception just because an older milestone suggests one.
- A cancelled session returns unused time for manual rescheduling; there is no automatic reschedule and no cancellation email. Once a session has run for 30 minutes, charge elapsed time against purchased hours (e.g. 30 minutes elapsed consumes 0.5 h). Preserve cancellation actor/time/reason in the audit trail.
- One enrollment may cover multiple offerings, including general homework/school-work help. CET means college entrance preparation; HSET means high-school entrance preparation; admins can manage offerings.
- Quezon City uses Asia/Manila. In-person lessons run daily from 08:00 to 18:00. Online lessons can use all 24 hours. Administrators control the branch hours and the all-day online option. Existing configurations retain their saved limits until updated.
- Sessions can be online or in person at an admin-managed branch. Admin manages branches and capacity. Confirm and document the capacity rule (recommended: maximum concurrent in-person sessions per branch; online sessions do not consume branch capacity) before implementing enforcement.
- Admin alone releases a student back to the pool. A tutor can request release/reassignment from admin. Families have no accounts or self-service schedule in v1.

## Foundation and Sprint 1 — settle decisions, data, domain, core UI

### [BW-001] Reconcile the backlog's product rules and capacity policy
- **Type:** [ ] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [x] Spike  [x] Documentation
- **Priority:** P0
- **Phase:** Foundation
- **Owner:** BE2
- **Collaborators:** BE1, FE, DQ
- **Depends on:** None
- **Status:** Code Review (awaiting product owner approval and DQ review)

**Where it is recorded:** answers and open questions Q26–Q30 (with affected tickets) in `05-open-questions.md`; rules and examples AT-01 to AT-17 in `02-requirements-and-business-rules.md`.

**Outcome:** One implementable source of truth for rules that diverge between the original roadmap and answered questions.

**Scope:** Record the decisions above in the relevant requirements/data-model docs; specify how available balance is computed, whether consumed hours are rounded (recommend 30-minute increments), cancellation behavior just before/at/after 30 minutes, and what happens when a cancelled session is already completed. Define branch capacity semantics, whether overlapping intervals count against capacity, and how simultaneous booking attempts are handled. Capture any still-unanswered choice as an explicit product decision, not an implicit code assumption.

**Acceptance criteria**
- [ ] Requirements and schema/API docs agree on no overbooking, post-30-minute cancellation charge, multiple offerings, branches, and capacity.
- [ ] Product owner approves the capacity and cancellation boundary rules before dependent implementation is marked Ready.
- [ ] Any changed behavior has a named acceptance test example.

**QA — pass only when**
- [ ] DQ reviews the examples against the updated requirement docs; no conflicting rule remains in `04-milestones.md`.
- [ ] Decision record and affected ticket links are attached.

### [BW-002] Complete and verify preview/production delivery plumbing
- **Type:** [ ] Feature  [ ] Bug  [ ] Tech debt  [x] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P0
- **Phase:** Foundation
- **Owner:** DQ
- **Collaborators:** BE2
- **Depends on:** None
- **Status:** Backlog

**Outcome:** Existing CI and E2E workflow files work against the actual repository, preview deployment, and isolated database.

**Scope:** Verify GitHub Actions secrets/permissions, Vercel preview deployment status discovery, Neon preview branch provisioning/migrations/seeds, protected `main` checks, production variables, rollback procedure, and `/api/health` smoke checks. Fix only what fails; do not replace the existing workflows without evidence.

**Acceptance criteria**
- [ ] PR CI runs lint, format, type-check, unit, and integration checks successfully against Postgres.
- [ ] A PR receives a working preview and isolated database; Playwright workflow discovers it and runs against it.
- [ ] Required checks and branch protection are enabled; production secrets are configured per environment and absent from git.
- [ ] Health check failure is visible as a failed release/smoke check; rollback steps are documented.

**QA — pass only when**
- [ ] DQ demonstrates one successful PR run and one intentionally failing check blocks merge (then removes the test failure).
- [ ] Preview database isolation and production smoke procedure are verified without using production student data.
- [ ] Evidence includes CI run, preview URL, and configuration checklist (never secret values).

### [BW-003] Implement the enrollment, catalog, branch and session data model
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P0
- **Phase:** Sprint 1
- **Owner:** BE2
- **Collaborators:** BE1, DQ
- **Depends on:** BW-001, BW-002
- **Status:** Backlog

**Outcome:** Durable, migration-managed data supports the answered business rules and all upcoming flows.

**Scope:** Add Prisma/client or repository-managed schema and migrations consistent with the chosen architecture. Cover users/roles, students/guardians/consent, enrollments, multiple offerings per enrollment, requested and current recurring slots, payment and hours accounting, sessions/cancellations, email idempotency/logs, audit log, settings, branches/capacity, and online/in-person delivery. Add constraints/indexes and development seed data. Keep student medical/sensitive notes out of scope unless the approved privacy model permits them.

**Acceptance criteria**
- [ ] A clean database can be migrated and seeded repeatedly; changes use versioned migrations.
- [ ] Enrollment can reference multiple active offerings without duplicating student/contact records.
- [ ] Payment, consumed/cancelled session time, and remaining paid balance can be represented without lossy fractional-hour rounding.
- [ ] Branch address/active state/capacity and session delivery mode/location are representable; online sessions need not occupy a branch.
- [ ] Unique/idempotency and ownership constraints required by assignment and email workflows are enforceable transactionally.
- [ ] Seed contains admin, active/inactive tutors, multiple offerings, branches, and representative enrollment/session states; no real personal data.

**QA — pass only when**
- [ ] Integration tests cover clean migration, seed repeatability, constraints, multi-offering enrollment, and balance precision.
- [ ] Migration is exercised on both local Postgres and a preview branch; rollback/forward-compatibility notes are recorded.
- [ ] DQ confirms fixtures contain synthetic data only.

### [BW-004] Build scheduling validation, generation and hours accounting
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P0
- **Phase:** Sprint 1
- **Owner:** BE1
- **Collaborators:** BE2, DQ
- **Depends on:** BW-001
- **Status:** Backlog

**Outcome:** Pure, deterministic domain functions enforce the agreed schedule and paid-hours rules.

**Scope:** Implement shared domain code for half-hour input validation, operating-day/time limits (06:00–24:00, daily), overlap detection, start-date bounds, weekly/biweekly recurring slots, DST-safe generation in the configured time zone, shortened final sessions, computed session status, and paid-hours ledger. Pass the current time as an input; do not read the system clock or database in the domain layer.

**Acceptance criteria**
- [ ] All applicable examples BR-1–BR-8 in `02-requirements-and-business-rules.md` have deterministic unit coverage, updated for 06:00–24:00 and UTC+08:00.
- [ ] Weekly and biweekly generation skips slots before a midweek start date and stops exactly at purchased hours.
- [ ] Status boundaries are correct immediately before start, at start, and at end.
- [ ] Ledger distinguishes completed, upcoming scheduled, cancelled/returned, consumed late-cancellation time, and unscheduled balance.
- [ ] A schedule/session that would spend more than available paid balance is rejected with a stable typed error; never saves an over-hours session.

**QA — pass only when**
- [ ] Unit tests include overlap boundaries, midnight/operating-hours boundaries, half-hour precision, biweekly cadence, DST transition, shortened final session, and cancellation charge at 29:59/30:00.
- [ ] Domain tests run without DB/network and meet the agreed coverage threshold.
- [ ] DQ checks representative totals manually against a calculation fixture.

### [BW-005] Add validated public catalog and settings read APIs
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 1
- **Owner:** BE2
- **Collaborators:** FE, DQ
- **Depends on:** BW-003
- **Status:** Backlog

**Outcome:** The enrollment UI can obtain only the public fields it needs.

**Scope:** Implement public read endpoints for active tutors and grouped offerings/categories, with multiple offerings and general tutoring supported. Public tutor response must not expose private contact details. Keep branch and payment/rate settings private unless the approved form design requires a public-safe subset.

**Acceptance criteria**
- [ ] Responses are typed, stable, and exclude inactive tutors/offerings.
- [ ] No private email, phone, admin settings or payment details leak from public list endpoints.
- [ ] Empty catalog and unavailable database produce explicit, actionable non-success responses.

**QA — pass only when**
- [ ] Integration tests verify active filtering, grouping, multiple offerings, response shape and absence of private fields.
- [ ] E2E or API smoke test confirms the form can load offerings/tutors from the preview API.

### [BW-006] Build the family enrollment wizard and schedule preview
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 1–2
- **Owner:** FE
- **Collaborators:** BE1, BE2, DQ
- **Depends on:** BW-004, BW-005
- **Status:** Backlog

**Outcome:** A family can complete a clear, accessible, mobile-first enrollment request.

**Scope:** Implement details/guardian/consent, multi-offering selection and notes, tutor preference, hours/start date/cadence/recurring slots, schedule preview, review and payment instructions, submission/success/error states. Show editable rate and amount due when configured. Provide online/in-person choice and branch selection when needed by the approved enrollment flow. Use server validation as authoritative.

**Acceptance criteria**
- [ ] Wizard preserves entered data when navigating backward and never submits incomplete/invalid data.
- [ ] Guardian fields are required for minors; all offerings and tutor choices come from active catalog data.
- [ ] Live preview matches server/domain generation, including biweekly sessions and a shortened last session.
- [ ] Hours, schedule, rate/total, payment instructions, selected delivery details and consent are reviewable before submit.
- [ ] Keyboard and screen-reader labels/errors are usable; mobile layout works at phone width.

**QA — pass only when**
- [ ] Component tests cover required/conditional fields, repeated slot add/remove, validation errors and state preservation.
- [ ] E2E covers valid and invalid form paths, multi-offering choice, schedule preview, phone viewport, and accessible error focus.
- [ ] DQ checks keyboard-only completion and runs axe (no serious/critical violations); visual check at phone and desktop widths.

## Sprint 2 — enrollment, payment, authentication and admin

### [BW-007] Add secure enrollment submission and email E1
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P0
- **Phase:** Sprint 2
- **Owner:** BE1
- **Collaborators:** BE2, FE, DQ
- **Depends on:** BW-003, BW-004, BW-006
- **Status:** Backlog

**Outcome:** Valid family requests are saved once, protected from abuse, and acknowledged.

**Scope:** Add authoritative server validation and transactional persistence for student/enrollment/multiple offerings/slots; unique reference code; Turnstile, honeypot and rate limits; E1 Resend template and email log. Email delivery failure must not discard a valid enrollment.

**Acceptance criteria**
- [ ] Invalid payloads return field-level errors and write no partial records.
- [ ] Valid requests store submitted status, immutable requested slots, consent time, selected offerings, and correct price snapshot/reference.
- [ ] Bot/rate-limit failures create no enrollment; rate limit returns `429` without leaking internals.
- [ ] E1 is addressed to applicable student/guardian emails, includes accurate summary/payment instructions, and is logged/idempotent.
- [ ] A provider outage is visible in logs/monitoring and does not turn a saved enrollment into a false failure.

**QA — pass only when**
- [ ] Integration tests cover transaction rollback, valid persistence, duplicate reference handling, bot/rate failures and mocked Resend success/failure.
- [ ] E2E completes the public flow from form through reference-code success page.
- [ ] DQ verifies message rendering and receipt in test inboxes; do not send real student data during testing.

### [BW-008] Implement sign-in, session security and role authorization
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P0
- **Phase:** Sprint 2
- **Owner:** BE2
- **Collaborators:** FE, DQ
- **Depends on:** BW-003, BW-002
- **Status:** Backlog

**Outcome:** Only active, registered staff can access the correct tutor/admin functions.

**Scope:** Complete Auth.js magic-link sign-in, session handling, active-account checks, `requireRole`/ownership guards, protected pages and API routes, neutral login-request response, and login rate limits. Configure secrets per environment.

**Acceptance criteria**
- [ ] Anonymous, wrong-role, inactive-user and cross-tutor access are denied server-side with consistent 401/403/404 behavior.
- [ ] No admin route or mutation is protected only by hiding a UI control.
- [ ] Login response does not reveal whether an email is registered; requests are rate limited.
- [ ] Session expiry/logout and invalid/expired links fail safely.

**QA — pass only when**
- [ ] API authorization tests cover anonymous, tutor, admin, inactive and another tutor for every route added in the phase.
- [ ] E2E covers login, logout, protected-route redirect and wrong-role denial.
- [ ] DQ verifies cookies/headers and confirms no auth secret or magic link is exposed in logs.

### [BW-009] Deliver admin enrollment, payment and pricing workflows
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 2
- **Owner:** BE2
- **Collaborators:** BE1, FE, DQ
- **Depends on:** BW-003, BW-008
- **Status:** Backlog

**Outcome:** Staff can find requests, record manual payments, and maintain configurable prices and instructions.

**Scope:** Admin list/search/filter, payment confirmation with amount/method/reference/date, editable payment instructions and payment rates per offering, and audit events. Payment confirmation starts the 3-day clock. Implement idempotent/state-checked transitions and E2 handoff to BE1.

**Acceptance criteria**
- [ ] Only admins can list/search or mutate payment/catalog settings.
- [ ] Payment confirmation records actor, timestamp, amount and reference; repeated or invalid transitions return clear conflicts.
- [ ] Rate and instructions are editable by admin, reflected in new enrollment reviews, and historical enrollment price is not silently rewritten.
- [ ] Search/filter supports the agreed status/name/reference fields and has explicit empty/error states.

**QA — pass only when**
- [ ] Integration tests cover role checks, valid/duplicate payment confirmation, audit record, setting updates and historical price retention.
- [ ] E2E covers admin list/search/filter, update pricing/instructions, confirm payment and visible updated status.
- [ ] DQ verifies a tutor cannot access admin APIs and review screens.

### [BW-010] Build admin UI for enrollments, payments and settings
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 2
- **Owner:** FE
- **Collaborators:** BE2, BE1, DQ
- **Depends on:** BW-008, BW-009
- **Status:** Backlog

**Outcome:** Center staff can operate enrollment and payment workflows without direct database access.

**Scope:** Login and admin navigation, searchable/filterable enrollment list, payment confirmation form, and admin-editable rates/payment instructions. Display validation, pending/success/error states and prevent accidental duplicate submission.

**Acceptance criteria**
- [ ] Admin can find a request by reference or name, see payment state, confirm a payment, and see the updated status.
- [ ] Invalid amount/date and repeated submission are explained without losing form context.
- [ ] Tutor and unauthenticated users cannot see admin content or data.

**QA — pass only when**
- [ ] E2E uses seeded requests and asserts payment state persists after reload.
- [ ] DQ checks keyboard access, responsive desktop/tablet layout and permission-denied behavior.

### [BW-011] Send payment confirmation email E2
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P2
- **Phase:** Sprint 2
- **Owner:** BE1
- **Collaborators:** BE2, DQ
- **Depends on:** BW-007, BW-009
- **Status:** Backlog

**Outcome:** Families receive confirmation when staff records payment.

**Scope:** Add E2 template and dispatch from successful payment-confirmation workflow, addressed to student and guardian as applicable; log and deduplicate sends. Never send E2 when payment transaction fails.

**Acceptance criteria**
- [ ] E2 contains correct received amount, date and next-step expectation.
- [ ] Each confirmed payment produces at most one E2; failed provider send is logged and eligible for retry.
- [ ] Duplicate confirmation attempts do not create duplicate email or alter payment.

**QA — pass only when**
- [ ] Integration tests cover successful, failed, retried and duplicate payment/email cases with mocked provider.
- [ ] DQ reviews rendered mobile template in a test mailbox.

### [BW-012] Complete public-flow E2E and email abuse/deliverability checks
- **Type:** [ ] Feature  [ ] Bug  [ ] Tech debt  [x] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 2
- **Owner:** DQ
- **Collaborators:** FE, BE1, BE2
- **Depends on:** BW-007, BW-008, BW-010, BW-011
- **Status:** Backlog

**Outcome:** Release gates prove the family-to-payment workflow works in preview.

**Scope:** Extend existing Playwright suite and test fixtures, verify Resend domain and preview keys, Turnstile/rate-limit behavior, mobile rendering and a safe production smoke procedure. Do not repeat the already-present workflow setup unless a failing verification identifies a concrete gap.

**Acceptance criteria**
- [ ] Preview E2E covers enrollment, validation, success reference, admin login/payment, E1/E2 dispatch behavior and role denial.
- [ ] Test fixtures/data can be reset and use fake identities.
- [ ] Email/domain check and production smoke/cleanup instructions are recorded.

**QA — pass only when**
- [ ] CI and preview E2E are green and a deliberate failure is shown to block release.
- [ ] DQ verifies test email in supported clients and confirms abuse controls do not block normal submission.

## Sprint 3 — tutor pool, students, sessions and calendar

### [BW-013] Implement paid enrollment pool and atomic tutor acceptance
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P0
- **Phase:** Sprint 3
- **Owner:** BE1
- **Collaborators:** BE2, DQ
- **Depends on:** BW-003, BW-004, BW-008, BW-009
- **Status:** Backlog

**Outcome:** Tutors see only eligible students and one tutor can claim each request.

**Scope:** Pool API grouped by preferred tutor vs others, minimal card data, detail access control, atomic accept/assignment/session generation. Any active tutor may accept; no exclusive preferred-tutor period.

**Acceptance criteria**
- [ ] Only payment-confirmed, unassigned requests are listed; unpaid, cancelled and assigned requests are absent.
- [ ] Contact details are available only in the authorized detail response, never bulk pool listing.
- [ ] Simultaneous accept attempts yield exactly one success; loser gets a clear conflict and no duplicate sessions.
- [ ] Accept transaction generates correct sessions and recurring schedule exactly once.

**QA — pass only when**
- [ ] Integration/concurrency test uses two tutors against the same enrollment and verifies atomic result and session count.
- [ ] Authorization test checks tutor cannot view non-pool/unowned contact data.
- [ ] Pool ordering, preferred badges and empty result are covered by API tests.

### [BW-014] Build tutor pool, detail and accept experience
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 3
- **Owner:** FE
- **Collaborators:** BE1, BE2, DQ
- **Depends on:** BW-013
- **Status:** Backlog

**Outcome:** Tutors can review paid requests and accept with confidence.

**Scope:** Requested-you and other-students groups, preference badge, schedule/program/hours summary, detail with contact and requested schedule, acceptance confirmation, empty/loading/error/conflict states.

**Acceptance criteria**
- [ ] Card contains only intended summary fields; full contact data appears only after authorized detail opens.
- [ ] Accept removes the card and refreshes the tutor's students list; race conflict explains another tutor accepted it.
- [ ] Responsive behavior supports desktop and phone without hiding key actions.

**QA — pass only when**
- [ ] E2E tests requested/other group, preference badge, no-result state, accept success and race conflict.
- [ ] DQ checks contact data isn't rendered in the card/initial pool response and tests keyboard access.

### [BW-015] Implement My Students and paid-hours ledger APIs
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 3
- **Owner:** BE1
- **Collaborators:** BE2, DQ
- **Depends on:** BW-003, BW-004, BW-013
- **Status:** Backlog

**Outcome:** Tutors see their own active/completed students and accurate remaining paid time.

**Scope:** Student list/detail, offerings, purchased/consumed/scheduled/available totals, next session and completion status. Scope every query to the signed-in tutor. Keep requested slots immutable.

**Acceptance criteria**
- [ ] Ledger reconciles to the paid amount; cancellation/refund/consumption updates available time consistently.
- [ ] Completed enrollment moves to past students when paid time is consumed and there are no eligible future sessions, per approved rule.
- [ ] Another tutor receives no student data (404 or approved non-disclosing response).

**QA — pass only when**
- [ ] Integration tests cover ledger with completed, upcoming, cancelled, and charged-late sessions, plus completed state.
- [ ] Ownership test verifies cross-tutor list/detail access is denied.

### [BW-016] Implement tutor sessions API and cancellation audit
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 3
- **Owner:** BE2
- **Collaborators:** BE1, DQ
- **Depends on:** BW-003, BW-004, BW-008
- **Status:** Backlog

**Outcome:** A tutor can retrieve their calendar sessions and safely cancel sessions.

**Scope:** Week query in center time zone, computed status, soft cancellation with optional reason, show-cancelled option, audit log. Enforce the agreed 30-minute cancellation charging rule and restore only unconsumed time. Do not send cancellation emails or auto-reschedule.

**Acceptance criteria**
- [ ] API returns only the logged-in tutor's sessions and correct weekly boundaries.
- [ ] Cancellation is authorized, idempotency/state checked, audited, and permitted for states explicitly approved in BW-001.
- [ ] A session cancelled before the charge threshold returns its unused amount; after threshold only elapsed/approved billable time is consumed.
- [ ] Repeated cancel and another tutor's session return safe, clear errors.

**QA — pass only when**
- [ ] Integration tests cover future, ongoing, exact-30-minute, before-30-minute, after-30-minute, completed, repeated, and cross-tutor cases with a fake clock.
- [ ] Ledger and audit log are asserted together; no email is sent.

### [BW-017] Build tutor calendar, session dialog and cancellation UI
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 3
- **Owner:** FE
- **Collaborators:** BE2, DQ
- **Depends on:** BW-016
- **Status:** Backlog

**Outcome:** Tutors can use a readable weekly schedule and understand session state.

**Scope:** Week navigation, today, center-time-zone display, current status refresh, accessible text/icon labels, overlapping events, phone day view, session dialog, cancellation confirmation/reason and show-cancelled toggle.

**Acceptance criteria**
- [ ] Upcoming/ongoing/completed/cancelled are distinguishable without color alone; ongoing state refreshes without page reload.
- [ ] Session detail shows student, offerings/lesson, time, delivery/branch, status and cancellation action where permitted.
- [ ] Cancelled session visibility follows the toggle and visually indicates cancellation.
- [ ] Calendar handles overlapping sessions without obscuring click targets.

**QA — pass only when**
- [ ] Clock-controlled E2E covers status boundaries, 60-second refresh, time-zone conversion, week navigation, overlap and cancellation.
- [ ] DQ manually checks desktop/tablet/phone and keyboard/screen-reader labels; axe has no serious/critical violations.

### [BW-018] Deliver tutor My Students and past-student UI
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P2
- **Phase:** Sprint 3
- **Owner:** FE
- **Collaborators:** BE1, DQ
- **Depends on:** BW-015
- **Status:** Backlog

**Outcome:** Tutors can identify current students, remaining paid hours and completed enrollments.

**Scope:** Active/past tabs or equivalent, search if approved, next session and ledger summary. Do not display an “over by” allowance; sessions above paid balance are prohibited.

**Acceptance criteria**
- [ ] Active and completed lists match the server ledger and update after cancellation/add/edit actions.
- [ ] Tutor can open only their own student detail.
- [ ] Zero balance and no upcoming session have clear states.

**QA — pass only when**
- [ ] E2E verifies balance changes and completed enrollment moves to past view.
- [ ] DQ checks role restriction, empty states and responsive layout.

## Sprint 4 — scheduling changes, branches/capacity, email automation and launch

### [BW-019] Implement recurring-schedule editing and safe regeneration
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 4
- **Owner:** BE1
- **Collaborators:** BE2, FE, DQ
- **Depends on:** BW-004, BW-015, BW-016
- **Status:** Backlog

**Outcome:** Tutors can adjust future recurring sessions without changing the historical record or spending unpaid time.

**Scope:** Effective-from date, recurring slot replacement, preserve original requested slots, preserve past sessions and manually added sessions, regenerate eligible future generated sessions. Reconcile retained make-up/extra sessions against available balance; reject any result that exceeds paid hours.

**Acceptance criteria**
- [ ] Past sessions and manual sessions remain unchanged; only eligible future generated sessions are replaced.
- [ ] Generated schedule exactly matches the new cadence/slots and remaining paid hours.
- [ ] Over-budget edits are rejected with a clear balance explanation (not saved as an overage).
- [ ] Before/after schedule, actor and timestamp are audited.

**QA — pass only when**
- [ ] Integration tests cover effective date boundary, preserving manual/past sessions, remaining balance, over-budget rejection and audit.
- [ ] E2E verifies saved schedule appears in calendar and ledger without stale events.

### [BW-020] Add and validate branch management and session capacity
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 4
- **Owner:** BE2
- **Collaborators:** FE, BE1, DQ
- **Depends on:** BW-001, BW-003
- **Status:** Backlog

**Outcome:** Admin-managed branches and capacity prevent accepting an in-person booking when a location is full.

**Scope:** Admin create/edit/deactivate branches and set capacity; support the two initial addresses as seed examples only (not hard-coded). Validate branch and time-window availability transactionally when a location-bound session is created, accepted, or edited. Exclude online sessions from branch occupancy. Implement the approved policy from BW-001.

**Acceptance criteria**
- [ ] Admin can edit/add/deactivate branches and configure capacity without deployment.
- [ ] In-person session must reference an active branch; online session does not occupy branch capacity.
- [ ] Capacity boundary, overlapping interval and concurrent create/accept attempts cannot exceed the approved limit.
- [ ] Rejected booking returns a useful capacity error and writes no partial data.

**QA — pass only when**
- [ ] Integration/concurrency tests cover capacity-minus-one, exact capacity, over-capacity, non-overlapping times, online sessions, inactive branch and simultaneous booking.
- [ ] E2E covers branch administration and a full-location booking rejection.
- [ ] DQ checks no production addresses or student details are exposed in public responses beyond approved display information.

### [BW-021] Build admin tutor, offering, branch and settings management
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 4
- **Owner:** FE
- **Collaborators:** BE2, DQ
- **Depends on:** BW-009, BW-020
- **Status:** Backlog

**Outcome:** Admins maintain the people, programs, branches and center rules used by the app.

**Scope:** Admin screens for tutors (add/deactivate), offerings (including CET/HSET and general help), branch address/capacity, time zone/opening hours and payment settings. Include permission-denied, validation and confirmation states.

**Acceptance criteria**
- [ ] Deactivated tutors/offerings/branches are not offered for new enrollment or booking; historical records remain understandable.
- [ ] Admin changes are audited and affect subsequent form/API data without redeploy.
- [ ] Only admins can access these screens and mutations.

**QA — pass only when**
- [ ] E2E creates/edits/deactivates a tutor, offering and branch and verifies downstream lists/validation.
- [ ] DQ checks responsive layout, keyboard access, input validation and role denial.

### [BW-022] Add manual session booking with paid-balance enforcement
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 4
- **Owner:** BE2
- **Collaborators:** BE1, FE, DQ
- **Depends on:** BW-004, BW-015, BW-016, BW-020
- **Status:** Backlog

**Outcome:** Tutors add agreed make-up/additional sessions without exceeding paid time or branch capacity.

**Scope:** Create session for tutor-owned student with date/time, lesson/offerings, type, delivery mode and optional branch. Validate operating hours, schedule, capacity and available paid balance in a transaction; audit the action. No automatic rescheduling.

**Acceptance criteria**
- [ ] Invalid interval, unauthorized student, invalid branch, full branch, or insufficient paid balance is rejected with no partial session.
- [ ] Valid session reduces available paid hours and appears in calendar/ledger.
- [ ] Concurrent booking cannot overspend balance or exceed capacity.

**QA — pass only when**
- [ ] Integration tests cover each validation, balance exact-fit/over-limit, capacity, ownership and concurrent insertion.
- [ ] E2E verifies successful make-up, rejected unpaid overage and resulting ledger/calendar state.

### [BW-023] Build manual session and recurring schedule editor UI
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 4
- **Owner:** FE
- **Collaborators:** BE1, BE2, DQ
- **Depends on:** BW-019, BW-022
- **Status:** Backlog

**Outcome:** Tutors can make agreed schedule changes and add a single session from the calendar.

**Scope:** Reuse the slot editor; add effective-from schedule form, empty-calendar add-session flow, prefilling date/time, student/lesson/type/delivery/branch selection, remaining-balance display, rejection states and refreshed calendar.

**Acceptance criteria**
- [ ] Tutor can save a valid change and sees future sessions/ledger refresh.
- [ ] Insufficient balance or full branch blocks save and explains next step; no “over by” success state.
- [ ] Cancelled hours are available for manually created make-ups according to the agreed cancellation policy.

**QA — pass only when**
- [ ] E2E covers valid schedule edit, valid make-up, insufficient balance, full branch, cancel-and-manually-rebook and immediate calendar update.
- [ ] DQ checks phone/tablet/desktop, keyboard controls and accessible validation.

### [BW-024] Add admin cancel/release and tutor release-request workflow
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 4
- **Owner:** BE2
- **Collaborators:** FE, BE1, DQ
- **Depends on:** BW-008, BW-013, BW-016
- **Status:** Backlog

**Outcome:** Admin controls enrollment cancellation and reassignment; tutors can ask admin to take back a student.

**Scope:** Admin cancel/release action, retain historical records, cancel applicable future generated sessions, audit all transitions, return eligible unpaid hours, and provide tutor request with reason and admin visibility. Only admin changes tutor assignment.

**Acceptance criteria**
- [ ] Tutor cannot release/reassign directly; can submit and view a request.
- [ ] Admin can approve/decline request, release or cancel with explicit confirmation and audit.
- [ ] Release returns eligible enrollment to paid/unassigned pool; future sessions handled per approved rule, past history retained.
- [ ] Cancelled enrollment is not visible in active pool or new-booking flows.

**QA — pass only when**
- [ ] Integration tests cover role restrictions, approve/decline, historical retention, future-session handling, payment balance and audit.
- [ ] E2E covers tutor request, admin decision, and pool visibility after release.

### [BW-025] Automate E3/E4 assignment emails and retries
- **Type:** [x] Feature  [ ] Bug  [ ] Tech debt  [ ] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P1
- **Phase:** Sprint 4
- **Owner:** BE1
- **Collaborators:** BE2, DQ
- **Depends on:** BW-007, BW-009, BW-013, BW-002
- **Status:** Backlog

**Outcome:** Families and staff are notified at the correct point in the paid-to-assigned lifecycle.

**Scope:** E3 tutor assignment template, E4 unassigned admin alert, hourly protected cron, idempotent email logging and bounded retries. E3 may include tutor name and approved contact preference (optional Facebook); do not expose personal contact details by default. Include first session and center contact information.

**Acceptance criteria**
- [ ] E3 is sent only after payment age is at least 3 calendar days and tutor assignment exists; late assignment sends on the next hourly run.
- [ ] E4 is sent once at/after day 3 when still unassigned; assignment later still triggers E3.
- [ ] Duplicate cron runs never duplicate a successful email; failed sends retry up to configured limit and alert/log terminal failure.
- [ ] Invalid/missing cron secret is rejected; no private data beyond approved recipients/content is sent.

**QA — pass only when**
- [ ] Fake-clock integration tests cover just-before/at/after three days, assigned/unassigned, assigned on day five, duplicate runs, failure/retry exhaustion, and wrong secret.
- [ ] DQ verifies E3/E4 template rendering and recipient/privacy rules in test mailboxes.
- [ ] Preview confirms scheduled cron invocation and logs; production schedule is verified at launch.

### [BW-026] Complete launch security, privacy, performance and accessibility gate
- **Type:** [ ] Feature  [ ] Bug  [ ] Tech debt  [x] Chore  [ ] Spike  [ ] Documentation
- **Priority:** P0
- **Phase:** Sprint 4
- **Owner:** DQ
- **Collaborators:** BE1, BE2, FE
- **Depends on:** BW-008, BW-013, BW-016, BW-020, BW-022, BW-025
- **Status:** Backlog

**Outcome:** The release is safe, supportable and meets the documented service targets.

**Scope:** Run endpoint/role/ownership matrix, dependency and security-header review, rate-limit checks, mobile accessibility/Lighthouse, seeded-load performance, Sentry/alerts, privacy consent/retention review, Neon backup/restore drill, and migration/rollback rehearsal. Resolve or explicitly risk-accept findings; do not put real student records in test data.

**Acceptance criteria**
- [ ] No critical/high release-blocking security issues remain; role checks cover every protected route and mutation.
- [ ] Agreed performance targets are measured on realistic seeded data; regressions have an owner/ticket.
- [ ] Accessibility targets from requirements are met or a documented remediation plan is approved.
- [ ] Retention/anonymization policy and operational access are approved against applicable local law before production student data is loaded.
- [ ] Restore and rollback procedures succeed in a non-production environment.

**QA — pass only when**
- [ ] DQ attaches authorization matrix, Lighthouse/a11y results, performance results, dependency/security review, and restore evidence.
- [ ] Data retention and consent text have owner approval; no secrets/PII appear in logs or repo.
- [ ] Release blockers are fixed or explicitly accepted by the accountable owner.

### [BW-027] Run UAT, hand over guides and launch production
- **Type:** [ ] Feature  [ ] Bug  [ ] Tech debt  [x] Chore  [ ] Spike  [x] Documentation
- **Priority:** P0
- **Phase:** Launch
- **Owner:** DQ
- **Collaborators:** FE, BE1, BE2
- **Depends on:** BW-026 and all P0/P1 cards
- **Status:** Backlog

**Outcome:** Center staff approve real workflows and can operate the system after release.

**Scope:** Run client UAT using synthetic/approved test data: family enrollment, payment, tutor acceptance, schedule/calendar, cancellation charge, manual make-up, branch-capacity rejection, admin release, and notification timing. Prepare concise tutor/admin guides, production checklist, support/incident contacts and first-48-hour monitoring plan.

**Acceptance criteria**
- [ ] Client signs off each agreed UAT scenario; all blocking findings are fixed and re-tested.
- [ ] Production environment variables, domain/email sender, initial admin/tutor/catalog/branch data and feature flags are verified.
- [ ] Production deploy and migration complete; health endpoint and key user journeys pass smoke checks.
- [ ] Rollback, backup/restore, support owner and post-launch backlog are documented.

**QA — pass only when**
- [ ] DQ records UAT tester, date, evidence, and pass/fail per scenario; no unresolved launch blocker.
- [ ] Smoke test uses an approved test enrollment, verifies expected emails, then cleans up/anonymizes test data.
- [ ] DQ monitors errors, cron and email delivery after release and records handover completion.

## Suggested dependency order and release slices

1. **Foundation:** BW-001 and BW-002; then BW-003/BW-004 and public read APIs. Complete family wizard in parallel against agreed schemas.
2. **Enrollment MVP:** BW-007/BW-008/BW-009, then admin UI/email/E2E; do not expose a public submit flow until persistence, anti-abuse and email failure behavior pass.
3. **Tutor MVP:** BW-013 through BW-018; enable tutor portal only after authorization, race, ledger and calendar tests pass.
4. **Operations and launch:** BW-019 through BW-027; gate launch on capacity/cancellation rule approval, no-overbooking enforcement, email timing, privacy and UAT.

If capacity semantics or the cancellation boundary remain undecided, keep the affected implementation cards in `Blocked` rather than silently choosing behavior.
