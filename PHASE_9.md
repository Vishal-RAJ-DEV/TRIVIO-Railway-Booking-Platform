# Phase 9 — Passenger updates and railway operations

Backend `phase-9` builds on `phase-8` at `0e2a27a`. Pair it with `feat/trivio-ui-auth-integration` at `02ef589` in the separate frontend worktree. No merge into main is required to run the pair locally.

## Passenger workflows

- Sign in and use **Inbox** for berth offers, confirmations, cancellations, failed bookings and expired holds. Notifications start with new status transitions after migration. PostgreSQL writes each alert in the booking transaction and prevents duplicates per booking and event. Closing an offer marks that offer read. The inbox pages through 20 messages at a time and supports individual and bulk acknowledgement.
- The unread badge refreshes every 30 seconds while the app is visible and when the tab regains visibility. Active offers link directly to booking review. The link expires with the hold, and the server still checks eligibility. Passengers must return to TRIVIO to see offers. There is no background push, SMS or additional email delivery.
- Save a search with filters or favourite a train on a route. **Saved trips** lets the owner choose a fresh date, check current results or remove an item. Saving does not hold inventory.
- Timetables and booking details show the latest Operations report, a timestamp in IST and an explicit source. No report, unavailable data and cancelled schedules have distinct messages.

## Operations and administrators

The gateway requires `railway.manage` for all three staff tools.

- Publish on-time, delayed, disrupted or arrived status for an active departure. Delays require 1–1440 minutes and disruptions require a public explanation. The internal audit reason stays private. Reports are manual advisories. They do not change schedules, seat holds or refunds.
- Preview weekday departures over at most 90 calendar days and 31 matching dates. Confirm to submit each missing departure through the existing audited schedule workflow. Active and cancelled dates are skipped. If a request fails, earlier successful dates remain. Preview again before retrying. Batches do not renew automatically.
- Review seven days of bookings grouped by creation date in IST, current confirmed and cancelled counts, confirmed seats and the current waiting queue. These figures reflect current booking states, not a historical snapshot or a revenue report.

## Local setup and checks

The admin, booking and user databases each have a new Prisma migration. Run `npx prisma migrate deploy` and `npx prisma generate` in each corresponding service before starting the stack. All three were applied locally. No new environment keys are needed.

- Run `node --test admin-service/test/*.test.js booking-service/test/*.test.js payment-service/test/*.test.js search-service/test/departures.test.js scripts/check-env.test.js notification-service/test/cancellation.test.js` at the root. All 31 tests passed.
- With the paired frontend and local services running, `node scripts/smoke-local.js` passed all seven HTTP health checks, authentication, search and overlap/release checks. From user-service, `node --test test/local-staff.js` verified permissions, private notes, recurrence preview, aggregate activity and account isolation. `node --test test/local-coaches.js` exercised a real mobile Chrome session against local services, including saving a train, reloading, opening its timetable and visiting the inbox.
- From booking-service, run `node --test test/local-booking.js` first with no flags and then with one of `TEST_COACH=1`, `TEST_EXPIRED_HOLD=1`, `TEST_REJECTED_REFUND=1`, `TEST_STANDBY=1` at a time. All five scenarios passed using simulated payment and notification dependencies. The standby test requires the booking process stopped, an empty local queue and working admin, inventory, search, PostgreSQL and Redis. It covers concurrent promotion, offer creation and acknowledgement on cancellation.
- In the paired frontend, `npm test` passed 3 Node and 34 Vitest tests. `npm run test:browser` built the production app and checked nine routes in Chrome with API fixtures at 320 and 640 px, including axe checks and keyboard navigation.

## Release boundaries

Repeat scheduling was verified with a local preview and simulated UI submissions. No full recurring timetable was published. No live payment, email or public tunnel was needed. External Razorpay webhook delivery, provider failure simulation and the earlier sandbox refund retry remain separate release checks.
