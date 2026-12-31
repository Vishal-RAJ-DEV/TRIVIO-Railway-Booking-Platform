# Phase 8 · Waitlists, PNR tracking and distance fares

The backend branch `phase-8` starts at Phase 7 commit `28dd85d`. Use it with the separate `feat/trivio-ui-auth-integration` worktree at `14f759e`. No changes to main are required for local testing.

## Passenger workflow

1. Choose a sold-out class or a sold-out standard service. The seat screen checks the requested segment again before presenting the waitlist. If only one coach is sold out, check the other coaches in that class.
2. Join free with one passenger per queue entry. The queue is specific to the departure, boarding station, destination and class. Position 1 has RAC priority. There is no shared berth or right to travel while waiting.
3. Check **My Bookings** for the position, leave action or offer. Active queues refresh every 30 seconds while the page is open. The booking worker checks the head of each queue on the existing expiry cycle. It can offer one berth per queue per cycle.
4. A successful allocation creates a normal temporary booking and payment order. The offer deadline uses the existing hold timeout, capped by boarding time. Review the booking and complete payment before expiry. Joining and promotion cause no automatic charge. An expired offer loses its place.
5. Use the 10-digit TRIVIO PNR in **My Bookings** to retrieve current status. The booking owner can look it up, and authorized staff can use staff search. It is an internal TRIVIO reference with no connection to an external railway reservation system.
6. Review cancellation charges before confirming. A confirmed booking quotes the full fare with zero fee. An unpaid hold quotes zero. A quote does not promise completion by the payment provider. The booking detail tracks actual refund status.

## Fare policy

Only demo train **99007** uses distance pricing. The fare is the full class price times the distance between selected stops divided by the route distance. Round each berth to the nearest whole rupee, with a ₹1 minimum. For New Delhi to Kota the Sleeper fare is ₹185 and AC 3-tier is ₹420 for 465 of 1,384 km. Existing bookings retain their stored totals. Other trains retain their configured fixed fares.

Inventory calculates both departure summaries and individual seat prices. Booking uses the inventory price and checks that an offered seat does not exceed the fare accepted at entry. For standard services with differing seat prices, the waitlist displays the maximum price in that class.

## Data and operations

- Applied migrations and regenerated the Prisma clients in booking-service and inventory-service locally. The migrations assign existing bookings unique PNRs, create the waiting queue and backfill route distances for the seeded 99007 service. New schedules copy distances from the route event. No new environment variables are required.
- A database uniqueness constraint prevents two waiting entries for the same account in the same queue. The booking transaction checks first place and claims the entry atomically. A failed allocation can be retried. Leaving or closing the queue clears its passenger data. An issued booking keeps its own passenger snapshot.
- Passenger routes below the gateway require sign-in. Use `GET /api/bookings/pnr/:pnr`, `GET /api/bookings/standby`, `POST /api/bookings/standby` and `DELETE /api/bookings/standby/:id`.
- Offers are shown in the application. No separate offer email or SMS is sent. The confirmation email template includes the PNR.

## Verification

- Backend unit suites passed 28 tests. The local gateway smoke test covered service health, login, train search, journey validation and seat overlap and release. The staff integration test verified owner lookup, cross-account denial and invalid PNR handling. The existing live Chrome coach selection and passenger-entry test passed.
- Run `node --test test/local-booking.js` from booking-service, then repeat with one flag at a time. The baseline, `TEST_COACH=1`, `TEST_EXPIRED_HOLD=1`, `TEST_REJECTED_REFUND=1` and `TEST_STANDBY=1` passed. Payment and notification dependencies were simulated. Confirmation HTML was checked locally.
- Run the standby variant only against an empty local queue with the live booking process stopped and admin, inventory, search, PostgreSQL and Redis running. It limits the inventory view to a single real berth. It confirms a booking, queues two accounts, cancels the first booking, rejects an attempt to jump the queue, races two allocation calls and checks exactly one new order, the next RAC position, withdrawal and release. The test invokes the same allocation function used by the worker.
- Run `npm test` and `npm run test:browser` in the paired frontend for UI, production build and browser regressions. The production build and the seven-screen browser suite passed. The tests cover waitlist forms, unavailable inventory, queue updates, PNR lookup, keyboard navigation and quote rendering.

## Release boundaries

No live payment, refund or email was requested. External webhook delivery, provider-side failure simulation and sandbox refund retry remain deferred. Before production, verify a full scheduled promotion with a sandbox payment and agree on a delivery channel for time-sensitive seat offers.
