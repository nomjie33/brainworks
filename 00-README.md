# Tutoring Center Enrollment System: Project Plan

Status: Planning phase, v0.1 (1 October 2026)
Owner: Web developer (contractor)
Client: Tutoring center

## How this plan is organised

| File | What it covers |
|---|---|
| `00-README.md` | This overview, key decisions at a glance, system diagrams |
| `01-architecture-and-stack.md` | Architecture pattern, language, framework, database hosting, deployment, environments, file structure |
| `02-requirements-and-business-rules.md` | Functional requirements per role, the hours/schedule validation rules, session status and hours accounting |
| `03-data-model-and-api.md` | Database schema, internal API endpoints, external services, email catalogue |
| `04-milestones.md` | Sprint milestones (4 bi-weekly sprints, 4 roles) with testable outcomes and the test-then-deploy pipeline every sprint goes through |
| `05-open-questions.md` | The client's answers, where each one is reflected, and questions still open |
| `06-kanban-backlog.md` | Workspace audit, reusable Kanban/QA checklist, and remaining implementation tickets |

## Product rules at a glance

Full wording is in `02-requirements-and-business-rules.md`.

- Only paid enrollments reach the tutor pool; any tutor can accept, first come first served.
- Sessions can never use more than the paid hours.
- Cancelled hours are returned and rescheduled manually. Once a session has run 30 minutes, the elapsed time is charged.
- One enrollment can cover several offerings, including homework help.
- Sessions are online or at a branch. Admin manages branches and capacity.
- The center is open every day, 06:00–24:00, UTC+8.
- Only admin can release a student from a tutor; tutors can request it.
- Families have no accounts. Emails: request received, payment received, and tutor assigned (3 days after payment).

## Key decisions at a glance

| Decision | Choice | One-line reason |
|---|---|---|
| Architecture | Layered (Presentation → API → Service → Repository → DB) plus a pure Domain layer | Scheduling/hours rules are the riskiest logic; isolating them makes them unit-testable without a database |
| Language | TypeScript (end to end) | One language for UI, API and validation; the same validation code runs in the browser and on the server |
| Framework | Next.js (App Router) with React | Full-stack in one project, one deployment, first-class Vercel support |
| Database | PostgreSQL on Neon (serverless Postgres) | Managed, free tier for dev, a database branch per pull request for safe testing |
| ORM | Prisma | Typed queries, versioned migrations |
| Auth | Auth.js (email magic link) for tutors and admin; students do not log in | No passwords to manage; students get a reference code instead |
| Email | Resend + React Email templates | Simple API, good deliverability, templates written as components |
| Scheduled jobs | Vercel Cron (hourly) | Drives the "tutor assigned" email 3 days after payment |
| Calendar UI | FullCalendar (time-grid week view) | Mature week view with click handlers for add/cancel |
| Hosting / deploy | Vercel (Pro plan, since this is commercial use) | Preview deployment per pull request, production on merge to `main` |
| CI | GitHub Actions | Lint, type-check, unit, integration, E2E gates before any deploy |
| Testing | Vitest (unit/integration), Playwright (E2E, with a controllable clock) | Time-dependent features (ongoing/completed colors, 3-day email) need a fake clock |

## Roles

1. Student / parent (public, no login): submits an enrollment request.
2. Tutor (logged in): browses unassigned students, accepts them, manages their weekly schedule.
3. Admin / center staff (logged in): an added role, not in the brief. Payment is manual, so someone at the center has to mark an enrollment as paid; that event starts the 3-day email clock. Admin also manages tutors, offerings and rates, branches and capacity, and center settings.

## System overview

```mermaid
flowchart LR
  S[Student / Parent] -- enrollment form --> APP[Next.js app on Vercel]
  T[Tutor] -- pool, students, weekly calendar --> APP
  A[Admin] -- confirm payment, manage tutors --> APP
  APP --> DB[(Neon PostgreSQL)]
  APP --> R[Resend email API]
  CRON[Vercel Cron, hourly] --> APP
  R -- confirmation / tutor-assigned emails --> S
```

## Enrollment lifecycle

```mermaid
stateDiagram-v2
  [*] --> SUBMITTED: student submits form (email E1)
  SUBMITTED --> PAYMENT_CONFIRMED: admin records manual payment
  SUBMITTED --> CANCELLED: admin cancels (no payment)
  PAYMENT_CONFIRMED --> ASSIGNED: tutor clicks Accept (sessions generated)
  ASSIGNED --> COMPLETED: all purchased hours consumed
  ASSIGNED --> CANCELLED: admin cancels
  note right of ASSIGNED: Email E3 (tutor assigned) goes out at\npayment + 3 days, or on assignment if later
```

## Scope

In scope for v1: everything in the brief, plus the admin screens needed to record payment and manage tutors, offerings, rates and branches.

Out of scope for v1 (candidates for later): online payment, invoices, student logins, automatic conflict resolution between overlapping students, SMS notifications, reporting dashboards, payroll for tutors.
