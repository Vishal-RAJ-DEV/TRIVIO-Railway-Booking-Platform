# Phase 7 · Coach layouts and class fares

Backend branch `phase-7` starts at Phase 6 commit `c710535`. Pair with UI commit `06a0e9d` on `feat/trivio-ui-auth-integration`.

## Try the new flow

Search New Delhi (NDLS) to Mumbai Central (MMCT) for a seeded date. Choose a class on 99007 Trivio Demo Express. Sign in if prompted. Choose a coach and select berths. The bottom bar shows all selected berths and the combined fare. Inventory is checked again at booking time.

This fictional service uses a local copy of the selected stops and timetable from the first seed route. These are demonstration fares and layouts, not official inventory. The local run created 14 new departures for 99007 from 1 to 14 January 2027 plus six new dates for existing services. Running the seed again fills missing dates in the next 14 days.

| Class | Coaches | Berths per coach | Sample fare per passenger |
| --- | --- | ---: | ---: |
| Sleeper (SL) | S1 | 72 | ₹550 |
| AC 3-tier (3A) | B1, B2 | 72 | ₹1,250 |
| AC 2-tier (2A) | A1 | 54 | ₹1,850 |

## Design decisions

- Operations and Administrator can choose **Generate berths by coach and travel class** when creating a train. Each coach takes a unique code, class, number of bays and fixed fare. Manual seat entry remains available.
- The initial limits are 1–24 coaches, 1–10 bays per coach and a whole-rupee fare of ₹1–100,000 per class. SL and 3A bays have eight berths. 2A bays have six and omit middle berths.
- The frontend preserves the requested class in the seat selection URL through login. The seat map uses segment availability, preserves bay positions during filtering and supports mixed classes within the existing seat limit. The selected class is a preference, not a reservation.
- Inventory supplies the authoritative price for each seat. The booking service sums those prices and persists coach, berth, class and fare alongside each booked seat. A train-wide seat number and stable seat ID preserve old clients and lock behaviour. Existing tickets without coach metadata retain their original seat numbers.
- Fares are fixed across segments. No distance tariff, concessions, dynamic pricing or changes to payment provider configuration are included.

## Setup and verification

Run Prisma generate and migrate deploy in admin-service, inventory-service and booking-service before restarting services. All three were applied locally. No new environment keys are required. Start the project with the paired frontend, wait for search and inventory health, then run `npm run seed` in admin-service using the local broker at localhost:9093.

- 26 backend unit tests and 28 frontend tests passed. Coverage includes invalid coach plans, class totals, a sold-out class, mixed selections, legacy labels and coach form submission.
- `node scripts/smoke-local.js` passed against the local services. The live departures API returned 270 berths for 99007 and 72 for legacy 12952.
- From booking-service run `node --test test/local-booking.js` normally and again with `TEST_COACH=1`. Both passed. The B2 booking preserved its 3A fare and berth through confirmation and cancellation. Payment and notification dependencies were simulated.
- From user-service run `node --test test/local-coaches.js` with Chrome and the paired UI installed. This test uses a temporary local account and the final seeded departure. At 320 px, AC 2-tier selection survived login and reload. A1-1 and B2-2 reached passenger entry with a combined ₹3,100. The test stopped before checkout and removed its account.
- From the paired frontend run `npm test` and `npm run test:browser` for unit, production build and browser regressions. The production build and seven-screen browser suite passed locally.

Live provider delivery, refund retry and failure simulation remain separate release checks. Printed tickets and delivered emails with the new labels still need a manual visual review.
