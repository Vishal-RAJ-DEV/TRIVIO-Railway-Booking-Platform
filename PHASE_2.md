# Phase 2 · Recoverable railway reservations

Pair backend branch `phase-2` with `feat/trivio-ui-auth-integration`. The frontend copy inside the backend branch is the original Phase 1 version. The new API requires both station IDs, so deploy the paired UI before allowing new bookings. No database migration or seed reset is needed.

## Local setup

Follow the existing [Phase 1 setup](PHASE_1.md). For a separate frontend checkout on Windows use these commands from the backend root. Skip the worktree command if the branch is already checked out there. Configure its frontend environment using the existing example.

```powershell
git worktree add tmp/trivio feat/trivio-ui-auth-integration
npm.cmd --prefix tmp/trivio/frontend ci
docker compose up -d
.\scripts\start-local.ps1 -FrontendPath tmp/trivio/frontend
```

Wait for service health and the notification consumer. Run `npm.cmd --prefix admin-service run seed` when the 14-day window needs extending. Keep the existing database port override if the database URLs use 5433.

## Contracts and assumptions

- Authenticated GET `/api/bookings/journeys/:scheduleId?from=<stationId>&to=<stationId>` returns a validated schedule, train, stops, boardingAt and arrivalAt. Schedule date is the date of origin. The route has local HH:mm times in India. A clock rollover advances one day. A leg exceeding 24 hours without an intermediate time needs explicit day offsets in a future schema.
- POST `/api/bookings/bookings` requires fromStationId and toStationId. Sequence hints must agree with the timetable. Select one to six distinct seats and one passenger per seat. The server calculates prices and caps the hold at boarding or ten minutes, whichever comes first.
- The retry key is scoped to the signed-in user. A changed payload under the same key returns a conflict. The booking, journey snapshot and request fingerprint are inserted atomically. On a timeout, retry the unchanged request or check My Bookings. A simultaneous request before the first transaction commits may return a seat conflict. Existing Phase 1 keys predate this scheme.
- GET `/api/bookings/bookings/:bookingId` includes serverTime, journey, paymentStatus, refundStatus and a checkout order only when eligible. The UI displays rupees and sends integer paise to checkout. Passenger drafts stay in memory. Reloading the seat route restores the journey. Reloading the review screen before a hold requires reselecting seats. Once submitted, use My Bookings to recover.
- A checkout signature alone does not confirm capture. The payment service checks the provider result against the order, amount and currency. A transaction saves payment state with an EVENT_PENDING audit row. The worker attempts delivery immediately and every ten seconds. Publication is at least once. Acknowledged rows become EVENT_SENT. A refund creation event does not complete a refund.
- Late captures cannot reopen closed bookings. Expiry while payment is pending invokes compensation. A captured charge on an already closed booking without a recorded refund shows REVIEW_REQUIRED. This requires operational follow-up. Automatic provider reconciliation, retrying failed refunds and staff tooling remain future work.

## Checks

```powershell
node --test admin-service/test/railway.test.js booking-service/test/journey.test.js payment-service/test/payment.test.js
npm.cmd --prefix tmp/trivio/frontend test
npm.cmd --prefix tmp/trivio/frontend run build
node scripts/smoke-local.js
Push-Location booking-service
try {
    node --test test/local-booking.js
    $env:TEST_EXPIRED_HOLD = '1'
    node --test test/local-booking.js
} finally {
    Remove-Item Env:TEST_EXPIRED_HOLD -ErrorAction SilentlyContinue
    Pop-Location
}
```

The smoke test requires seeded local infrastructure. It uses a temporary user and real inventory writes. The booking integration test uses real PostgreSQL, Redis, station and inventory services with simulated payment and notification calls. Payment transition tests simulate provider, persistence and broker behavior. The React test uses jsdom and simulated HTTP responses. None of these checks charges a customer, proves actual bank settlement or tests email delivery.

Before release verify the actual browser with JP to BTE, guest login, reload, final passenger edit, dismissal and resume. Exercise real sandbox callbacks, delayed capture, refund failure and broker recovery on an isolated test deployment. Verify no duplicate orders and no leaked holds.
