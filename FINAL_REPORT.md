# TRIVIO final project report

## Release decision

TRIVIO is a local demonstration release candidate. The source package pairs Phase 14 with the Trivio UI. Production launch remains on hold for provider verification, operating decisions and deployment checks. There was no live transaction, public endpoint registration, deployment, push or change to main in this phase.

The branch pair is `phase-14` (based on Phase 13 at `ff3a738`) and `feat/trivio-ui-auth-integration` at `f65a242`. The companion JSON manifest identifies the exact commits, combined Git tree and ZIP digest. See the [release guide](RELEASE.md) for setup and rollback.

## What passengers can do

| Area | Delivered |
| --- | --- |
| Account | Register with email verification, sign in with a password or Google, recover access, update a profile and manage saved passengers. |
| Discovery | Search stations, compare departures, filter fares and availability, open timetables, save searches and favourite trains. |
| Seat selection | Choose a class, coach and seats on supported services. Segment-aware inventory lets non-overlapping passengers reuse a seat. |
| Checkout | Review travellers and fare, reserve a timed hold, reopen an unpaid order, verify payment and track its status. |
| Travel | Review history, look up a booking by reference, print tickets and receipts, view staff-reported running updates and read inbox messages. |
| Changes | Review cancellation quotes, cancel an eligible passenger or booking, follow refunds and confirm a replacement before cancelling the original. |
| Assistance | Use help topics and passenger support tickets. Staff can respond while keeping internal notes private. |

### Demonstration rules

The railway catalog is seeded locally. Train running updates show the Operations source and timestamp. The demo train uses distance pricing, General and limited senior quota, and a 10% concession from age 60 based on declared age. Eligible cancellations before boarding use full seat-fare refunds. Rescheduling consists of two explicit transactions. Holding a replacement alone does not cancel the original.

Standby uses a free queue per journey and class. RAC has priority and each queue is first-in, first-out. There is no berth sharing. Promotion gives the passenger a temporary offer requiring checkout. These choices are project rules and do not represent official railway policy.

## Staff and services

| Role | Scope |
| --- | --- |
| Support | Masked account lookup, booking context, notes and help requests |
| Operations | Stations, routes, trains, schedules, availability and running updates |
| Finance | Payment review, refund status and eligible retries |
| Administrator | Staff capabilities plus protected account controls, roles, suspension, audit and gateway diagnostics |

The React frontend calls the gateway. User, admin, inventory, booking and payment services own separate PostgreSQL databases. Search uses Elasticsearch. Redis supports sessions, rate limits and booking locks. Kafka carries updates between services, including events for the notification worker. Compose runs development dependencies. Node runs the application processes.

## Implementation record

- [Phase 1](PHASE_1.md), [Phase 2](PHASE_2.md), [Phase 3](PHASE_3.md) and [provider checks](PHASE_3_1.md) cover the catalog, reservation consistency, recovery and integrations.
- [Phase 4](PHASE_4.md), [Phase 5](PHASE_5.md) and [Phase 6](PHASE_6.md) cover passenger accounts, staff operations and accessibility.
- [Phase 7](PHASE_7.md), [Phase 8](PHASE_8.md), [Phase 9](PHASE_9.md) and [Phase 10](PHASE_10.md) cover coaches, fares, waitlists, status updates and booking changes.
- [Phase 11](PHASE_11.md), [Phase 12](PHASE_12.md) and [Phase 13](PHASE_13.md) cover passenger support, reliability and browser integration.
- Phase 14 adds a paired source archive, migration replay, release checks, corrected email link configuration and a deployment checklist. The clean installation exposed a missing Prisma generation step, now included in CI.

## Verification evidence

### Phase 14 local results

| Check | Result |
| --- | --- |
| Branch combination | Git produced a conflict-free tree. The preview used committed sources and excluded the original workspace's uncommitted files. |
| Installation | Nine package lockfiles installed. After a download reset, inventory used the booking install's Prisma schema engine with the same pinned 7.5.0 engine revision. All five clients generated. |
| Migration replay | Prisma deployed 21 migrations to fresh local databases. Admin 4, inventory 3, booking 7, payment 1 and user 6. Verified the recorded migration names and removed the test databases. |
| Configuration | Local service settings and test integration configuration passed consistency checks. This does not validate provider availability. |
| Unit and component suites | 47 backend, 3 frontend Node and 40 frontend Vitest tests passed. |
| UI build and layout | Production build passed. Chrome fixture checks covered 16 routes at 320 and 640 CSS pixels, keyboard navigation, focus, reload and automated accessibility. |
| Integrated browser journeys | Chrome confirmed a ticket after reload, cancelled it and displayed a completed full refund. Edge at a phone-sized viewport exercised a decline. Both released the seat. Duplicate callbacks produced one published result per order and one completed refund. The three expected notification messages reached the mail fixture once each. |

The new CI workflow was exercised through its local commands. No hosted GitHub Actions run was triggered. The integrated tests used local PostgreSQL, Redis, Kafka, Elasticsearch and the seeded demo railway. Checkout callbacks were signed locally. The payment provider and outbound mail were simulated. The tests do not establish real-device accessibility or production capacity.

### Evidence from earlier phases

Phase 13 tested the staff roles and a passenger account. Twelve competing requests for one seat yielded a single successful hold and eleven conflicts. Earlier Test Mode runs confirmed two simulated payments and processed a full refund after retry. Google sign-in and delivery of OTP, welcome, confirmation and cancellation email were previously verified. These provider checks were not repeated during Phase 14.

## Before a public release

1. **Payments.** Supply an approved staging HTTPS endpoint for the signed webhook path. Verify Razorpay Test Mode delivery and an actual provider-generated decline. Recheck delayed capture, partial refunds, rejected refund recovery and provider reconciliation on the final deployment. Preserve idempotency and review existing provider refunds before retrying.
2. **Passenger communications.** Verify seat-offer email delivery and expiry with real staging accounts, Google origins and the verified sender. Validate ticket printing and screen-reader use on representative devices.
3. **Operations.** Approve the timetable source, operating and concession rules, customer data retention and support access. Test alerting, load, backup restoration and rollback on staging. Keep developer secrets and Compose defaults out of production.
4. **Source control.** Review the separate local Compose port override, inventory comments, user lockfile metadata and profile-controller edit before deciding whether to keep them. The untracked planning documents are also outside the source archive. Review and approve the combined release before merging into main.

The release package is for local evaluation. A public booking service requires the remaining checks above.
