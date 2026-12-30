# Release checks and staff handover

## Verified on synthetic records

The desktop and phone staff tests discover handlers in the admin and tutor API directories. They verify 401 without a session and 403 with the other staff role, including mutations with a valid origin. The December 30 run covered 22 admin and 13 tutor operations. Separate integration tests cover ownership, session balances, conflicting changes and branch capacity.

The local mobile Lighthouse run on the enrollment entry step scored 100 for automated accessibility and 74 for performance. This result does not certify the entire form. Repeat with the real challenge widget, keyboard and assistive technology before launch.

With 100 pending requests and 35 assigned enrollments on loopback, the first pool load took 2.64 seconds. Limiting initial rendering to 12 cards per group reduced it to 2.36 seconds. Subsequent pool loads took 361–489 ms. The first calendar load took 586 ms. BW-026 remains open for the cold pool load and representative hosted measurements against the two-second target.

## Retention maintenance

The maintenance script is separate from application startup, deployment and the notification schedule. Use a dedicated maintenance connection in RETENTION_DATABASE_URL. Running `node scripts/retention.mjs` reports only a count and rolls back. Test on a disposable copy first. The script excludes active enrollments, pending releases, leased deliveries, recent submissions and students with no completed session.

Only after verifying the database target, backup, applicable holds and owner authorization for irreversible changes may an operator set RETENTION_CONFIRM_DATABASE to the exact database name and use the explicit `--apply` option during a maintenance window. This locks affected tables without waiting and runs one transaction. It removes direct contact details, free text, reference codes, provider identifiers and linked audit payloads. Counts, financial amounts, lesson times and relationships remain. Review indirect identification risks and separate backup and provider retention before treating this as full anonymization.

## Launch gate

For Quezon City, verify the administrator can save Asia/Manila, 08:00–18:00 and all-day online lessons together. Reload before checking both delivery modes. In-person lessons must finish by 18:00. Online sessions can start at 00:00 or finish at 24:00. Use separate slots across midnight. Check a new request, acceptance, a manual lesson and a schedule change. Existing bookings keep their instants.

Before reverting to a build without the online option, close intake and staff writes. Preserve the current schedule setting privately. The older validator rejects the extra `onlineAllDay` field, even when false. Restore the prior compatible setting under change control before rollback and verify health and schedule reads before reopening.

Keep enrollment and live mail closed pending hosted recovery, alerts, sender and scheduling verification, final accessibility and performance checks, and owner acceptance. Use synthetic records for rehearsals. Record the approved build, tester, date, outcome and unresolved issues for each scenario.

1. Submit adult and guardian requests and confirm the receipts and references.
2. Record payment once, verify the balance and check both receipt recipients.
3. Accept a student, edit a schedule and verify calendar and ledger updates.
4. Cancel and rebook a lesson. Confirm a full branch rejects overlapping sessions without consuming hours.
5. Approve a release and verify the new tutor receives only remaining time.
6. Confirm both day-three notices, delayed assignment and duplicate suppression.

The project owner handles incident coordination and rollback approval during the first 48 hours. At activation and hours 2, 6, 12, 24 and 48 verify health, access, provider quotas, pending jobs, error trends and booking balances. Check the first eligible day-three run separately. Pause affected workflows for incorrect billing, overbooking or exposure of private data. Follow the rollback procedure in 07-delivery-and-release.md.
