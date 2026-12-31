# Phase 10 — Booking changes and concessions

Backend `phase-10` branches from `phase-9` at `32600c1`. Pair it with frontend `feat/trivio-ui-auth-integration` at `4ae51dd`. Run Prisma migrate deploy and generate in booking-service and user-service before starting the stack. Both migrations ran locally. There are no new environment keys.

## Passenger changes

- Before boarding, a confirmed group can cancel one passenger at a time. The confirmation shows the seat fare after discounts and a zero fee. The last passenger uses whole-ticket cancellation. Booking changes retain the PNR and update the active passenger list, seats and fare. The payment receipt retains the original charge.
- To change departures, open **Booking Details → Reschedule trip**. Search another date, book and pay separately, then return to the original and enter the new PNR. Confirm cancellation explicitly. Both trips remain booked until then. The server checks ownership, a newer confirmed booking on another departure, matching endpoints and passenger names, ages and genders. There is no automatic transfer or fare netting.
- On demo train 99007, the review screen offers a senior quota for declared ages 60 and above. The demo limit is four discounted passengers per departure across all classes and segments. Eligible seats receive 10% off under that option. Other seats remain General. This is a concession limit, not a reserved physical berth block. A full quota returns an error so the passenger can choose General. Waitlist offers retain their original General fare.
- Under account preferences, seat-offer email is opt-in and separate from confirmations. The in-app inbox remains available without email. The notification consumer skips expired offers. Email is best effort and does not extend the hold.

## Recovery and limits

Cancellation writes an owner-scoped record in the same database transaction that removes the passenger and reduces the active ticket fare. The release targets the original booking and seat. The worker can retry unfinished requests at two-minute intervals for up to five attempts including the first. After that the booking page directs passengers to support. A requested refund is not a settled refund.

Payment processing locks the payment order while reserving the refund amount in paise. Outstanding requests count toward the refundable balance. After an uncertain provider response the reservation remains pending to prevent a second payout. Provider reconciliation is required before releasing such a reservation. The development test simulates this reconciliation step. No automatic provider lookup was added.

## Verification

- 35 backend unit tests passed across booking, admin, payment, search, notifications and environment checks.
- `node scripts/smoke-local.js` passed against all seven HTTP services, including unauthenticated and missing-booking access checks for the cancellation route. In user-service, `node --test test/local-account.js` verified preference persistence.
- In booking-service, run `node --test test/local-booking.js` with local admin, search and inventory running and the live booking process stopped. The baseline plus separate TEST_COACH, TEST_EXPIRED_HOLD, TEST_REJECTED_REFUND, TEST_STANDBY and TEST_CHANGES runs passed. Set just one flag to 1 per run. Standby requires an empty waiting queue. The changes test used two local departures, verified a retained seat and a released seat, repeated cancellation, rejected a pending replacement and kept the confirmed replacement. Refund requests were ₹1,125 and ₹1,250 on a ₹2,375 simulated payment.
- In payment-service, `node --test test/local-partial.js` passed using local PostgreSQL and a simulated gateway. It exercised concurrent refund reservations, partial and full settlement, and a timeout with duplicate prevention.
- In the paired frontend, `npm test` passed 3 Node and 35 Vitest tests. `npm run test:browser` built the production app and checked nine routes with API fixtures at 320 and 640 px. The new confirmation dialogs were exercised separately in component tests.

No live money moved. The booking tests simulated the payment and email endpoints. Live delivery of the new seat-offer email, public Razorpay webhook delivery, provider failure simulation and sandbox refund retry remain release checks.
