# 05: Open Questions and Assumptions

These are points the brief left unclear. The client has answered Q1–Q25, and **where an answer differs from the "Proposed default" column, the answer wins**. Q26–Q30 at the bottom are still open. "Needed by" is the sprint that depends on the answer.

## Answers at a glance

What was decided and where it is written up. FR/BR numbers are in `02-requirements-and-business-rules.md`.

| # | Decision | Reflected in |
|---|---|---|
| Q1 | Admin confirms manual payments | FR-A2 |
| Q2 | Only paid requests appear in the tutor pool | FR-T1 |
| Q3 | If unassigned at day 3, alert admin; email the family once a tutor accepts | BR-20, BR-21 |
| Q4 | 3 calendar days | BR-20 |
| Q5 | A shortened last session is fine; tell the family | BR-8, FR-S5 |
| Q6 | Any tutor can accept, first come first served | FR-T3 |
| Q7 | **Changed:** no going over paid hours | BR-17 |
| Q8 | **Changed:** hours return, rescheduling is manual, time is charged once a session has run 30 minutes | BR-16, BR-22 |
| Q9 | Weekly and every other week, flexible, Google Calendar-style repeat control | FR-S4 |
| Q10 | No student accounts; schedules agreed directly with the family | Section 1 |
| Q11 | No emails for cancelled, added or rescheduled sessions | BR-24 |
| Q12 | Send a "Payment received" email (E2) | BR-24 |
| Q13 | **Changed:** one enrollment can cover several offerings, including homework help | FR-S2 |
| Q14 | **Changed:** UTC+8, open every day 06:00–24:00 | BR-3 |
| Q15 | **Changed:** online or in person, admin-managed branches with capacity | FR-S9, FR-A6, BR-23 |
| Q16 | Only admin releases a student; tutors can request it | FR-A4, FR-T15 |
| Q17 | More hours means a new enrollment; top-up is post-launch | BR-17 |
| Q18 | Consent checkbox; anonymise 2 years after the last session | Non-functional requirements |
| Q19 | Guardian details required under 18 | FR-S1 |
| Q20 | Form shows hourly rate and amount due; admin edits rates | FR-S6, FR-A7 |
| Q21 | Cancelling is allowed at any time and audit-logged | FR-T12 |
| Q22 | Admin can add tutors, offerings and exam-prep types (CET: college entrance; HSET: high-school entrance) | FR-A3 |
| Q23 | Domain and sending address to be provided when needed | `04-milestones.md`, Sprints 1–2 |
| Q24 | Tutor name and center contacts; tutor phone, email or Facebook only if opted in | FR-S8 |
| Q25 | 1–2 center staff as admins | Section 7 |

## Payments and the enrollment flow

| # | Question | Why it matters | Proposed default | Needed by |
|---|---|---|---|---|
| Q1 | Who records that a manual payment was received? | The 3-day email clock starts at payment, so the system must know when payment happened. | Add an Admin role (center staff) with a "Confirm payment" action. | Sprint 2 |

Answer: yes go with default decision

| Q2 | Should requests that haven't been paid yet appear in the tutors' pool? | Tutors could accept students who never pay. | No. Only payment-confirmed requests appear in the pool. | Sprint 2 |

Answer: only payment confirmed requests appear in the pool

| Q3 | "Email of the tutor assigned after 3 days of paying": what if no tutor has accepted by day 3? | The email would have nothing to say. | Send it as soon as a tutor accepts after day 3, and alert admin at day 3 that the student is still unassigned. | Sprint 4 |

Answer: Send it as soon as a tutor accepts after day 3, and alert admin at day 3 that the student is still unassigned.

| Q4 | Is it 3 calendar days or 3 business days? Could it be "within 3 days" (send as soon as assigned) instead? | Changes the cron condition. | 3 calendar days, sent no earlier than that. | Sprint 4 |

Answer: 3 calendar days


| Q12 | Should families also get an email when payment is confirmed? | Reassures families between paying and hearing about their tutor. | Yes, a short "Payment received" email (E2). | Sprint 2 |

Answer: yes short payment received email

| Q17 | When a student wants more hours, is it a new enrollment or a top-up to the existing one? | Affects the data model and the tutor relationship. | New enrollment, pre-filled from the previous one, with the current tutor as preferred tutor. Top-up flow is post-launch. | Post-launch |

Answer: proceed with the default answer

| Q20 | Should the form show the hourly rate and the amount due? | Families need to know how much to pay. | Yes, if the center provides rates per program; otherwise payment instructions only. | Sprint 2 |

Answer: yes the form should show the hourly rate and the amount due. this shoould be editable by the admin


## Scheduling and hours

| # | Question | Why it matters | Proposed default | Needed by |
|---|---|---|---|---|
| Q5 | If purchased hours aren't an exact multiple of the weekly schedule (e.g. 10 h with 4.5 h/week), is a shortened final session OK, or should the form reject it? | Changes the validation rule. | Allow it; shorten the last session and tell the family in the preview. | Sprint 1 |

Answer: Shortened is okay and notify the family

| Q9 | Does "how frequent" mean sessions per week (covered by choosing days) or also every-other-week schedules? | Adds a cadence option. | Support Weekly and Every other week. | Sprint 1 |

Answer: Support weekly and every other week we hould remain flexible and customizeable to the students needs. We can draw inspiration to the interface of google calendar when creating repeating/reoccuring events.

| Q7 | Do make-up and additional sessions use up the purchased hours? What if they go over? | Determines the hours ledger. | Both use purchased hours. Going over is allowed but flagged as "Over by X h" for the center to collect payment. | Sprint 3 |

Answer: Both use purchased hours. We do not allow going over, must notify tutor and or admin that they must pay the balance before having exceeding session.

| Q8 | When a session is cancelled, what happens to those hours? | Could be returned, auto-rescheduled, or forfeited (e.g. no-show). | Returned to the unscheduled balance; tutor adds a make-up when agreed. A future "forfeit" option can be added if the center charges for late cancellations. | Sprint 3 |

Answer: can be returned rescheduled or forfeited. but NOOT auto-resched, this should be manually done. the hours are returned to the unscheduled balance. late cancellation is added onto the purchased hours of the student i.e. if the student enrolls 10hrs, cancels 30mins into a session then 30 minutes is taken up from their purchased time, now 9.5hrs consumable are left. note that this charge only applies 30minutes into the session.

| Q21 | Should there be any limit on cancelling sessions that are already completed (e.g. weeks later)? | Retroactive cancellation changes billed hours. | Allowed at any time (as the brief says), but every cancellation is audit-logged with who and when. | Sprint 3 |

Answer: yes, go with your default decision.


| Q14 | What time zone, opening hours and opening days does the center use? | Validation and calendar display. | Single center time zone, configurable; default hours 08:00–20:00, Monday–Sunday. | Sprint 1 |

Answer: time zone is UTC/GMT +8 hour in the philippines. we are open everyday of the week from 6am-12am. 

| Q15 | Are sessions online, in person, or both? Is there room booking? | May need a location/link field. | Add an optional "location / meeting link" text field per student; no room booking. | Sprint 2 |

Answer: sessions can be either online or in person. there is no room booking, just selection of branch: Bell Mansion #62 Road 13, Bagong Pag-asa, Quezon City, Philippines, 1105 OR H4W8+8VX, Lot 8 Block 6 Main street V.V. Country Homes, Countryside Dr, Cainta, 1900 Rizal but the branches should be editable or can be added onti by the admin. the admin must also be able to set a capacity for the center (if tooo many students are booked at a certain time, system should mark location as full). 

## Tutors and students

| # | Question | Why it matters | Proposed default | Needed by |
|---|---|---|---|---|
| Q6 | Can other tutors accept a student who chose a specific preferred tutor? Should the preferred tutor get a head start? | Fairness to the requested tutor vs speed for the family. | Visible to all tutors with a "Prefers: name" badge; no exclusive window. Optional later: 24-hour exclusive window for the preferred tutor. | Sprint 2 |

Answer: oother tutors can accept a student regardless of their preferred tutor. first come first serve basis.

| Q16 | Can a tutor give a student back after accepting? Who reassigns? | Mistaken accepts happen. | Only admin can release a student back to the pool; future sessions are cancelled when released. | Sprint 4 |

Answer: Only admin can release a student back to the pool. Tutors can also request to admin to give a student back after completing some sessions, can be reassigned to a different tutor.

| Q11 | Should families get an automatic email when the tutor cancels, adds or reschedules sessions? | The brief says these are communicated directly. | No automatic emails for these in v1. | Sprint 3 |

Answer: no emails.

| Q24 | Which tutor contact details may be shared in the "Your tutor" email? | Tutors' personal numbers. | Tutor name plus the center's contact details; tutor phone/email only if the tutor opts in. | Sprint 4 |

Answer: proceed with default answer with additional but optional contact for tutors to place their facebook.

| Q10 | Do students need accounts to view their schedule? | Extra scope. | No accounts in v1. Reference code only. A read-only schedule link is a post-launch option. | Post-launch |

Answer: no accounts. v1 shall assume that schedules are agreed upon manually through the communication channels

| Q13 | Can one enrollment cover several subjects? | Form and data model. | One program per enrollment; a second subject is a second enrollment. | Sprint 1 |

Answer: yes one enrollment can cover several. some tutors can simply be homework/regular school work help.

| Q19 | Up to what age is a guardian's contact required? | Form validation. | Guardian details required when the student is under 18. | Sprint 1 |

Answer: continue with default answer.


## Content, data and launch

| # | Question | Why it matters | Proposed default | Needed by |
|---|---|---|---|---|
| Q22 | Final list of tutors (names, emails), subjects, and the exact CET and HSET offerings (and what HSET stands for, so it's labelled correctly). | Seed data for production. | Client supplies a spreadsheet. | Sprint 1 |

Answer: admin should be able to make more tutors. cet is college entrance exam preparation, high school entrance exam preparation (there are many more other types, should also be editable by admin)

| Q18 | Which data-privacy law applies, and how long should records of former students be kept? | Consent wording and data retention. | Consent checkbox with privacy notice; keep records for 2 years after the last session, then anonymise. Center to confirm against local law. | Sprint 1 |

Answer: continue with default answer.

| Q23 | Domain name and sending email address (e.g. `enroll@center.com`), logo and colors. | Email deliverability needs DNS access early. | Client provides DNS access in week 1. | Sprint 2 |

Answer: to be provided when needed

| Q25 | Who will be the admin users, and who supports the system after launch? | Accounts and handover. | 1–2 center staff as admins; a maintenance arrangement agreed separately. | Sprint 4 |

Answer: continue with default answer.

## Still open: needs client approval

These came up while applying the answers. The docs currently follow the recommendation. Keep the affected tickets `Blocked` until each is answered.

| # | Question | Why it matters | Proposed default | Needed by |
|---|---|---|---|---|
| Q26 | What does branch capacity count? | Decides when a location is "full". | The number of in-person sessions running at the same moment at that branch. Online sessions don't count. (BW-003, BW-020, BW-022) | Sprint 1 |

Answer:

| Q27 | Once a session has run 30 minutes, exactly how much is charged on cancellation? | Changes the hours a family loses. | Elapsed time rounded down to 30-minute blocks: 30–59 min = 0.5 h, 60–89 min = 1 h. (BW-004, BW-015, BW-016) | Sprint 1 |

Answer:

| Q28 | What is charged if a session is cancelled after it has already ended? | A tutor would get more hours back by cancelling after the end than during the session. | Treat it as a correction (the session didn't happen): all hours returned, reason required. (BW-016, BW-017) | Sprint 3 |

Answer:

| Q29 | What is the rate when one enrollment covers offerings with different rates? | Changes the amount due. | The highest rate among the selected offerings applies to all hours. (BW-003, BW-006, BW-009) | Sprint 1 |

Answer:

| Q30 | Does a request that no tutor has accepted yet hold a place at a branch? | Decides when a branch fills up. | No. The form blocks times that are already full, but a place is only taken when sessions are created. (BW-006, BW-013, BW-020) | Sprint 2 |

Answer:

