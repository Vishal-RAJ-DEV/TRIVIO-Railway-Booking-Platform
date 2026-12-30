# Phase 4 · Passenger accounts and journey records

Use backend `phase-4` from `05dc552` with UI commit `2ae1f5d` on `feat/trivio-ui-auth-integration`. Keep the two branches separate until integration review.

## Local setup

Use the [Phase 3.1 environment](PHASE_3_1.md). Apply both additive migrations before starting the application. The booking migration copies recorded journey data and UTC boarding times from existing booking attempts. Records that lack a snapshot retain the origin date and remain available in the all-dates view.

~~~powershell
foreach ($directory in 'user-service','booking-service') {
    Push-Location $directory
    try {
        .\node_modules\.bin\prisma.cmd migrate deploy
        .\node_modules\.bin\prisma.cmd generate
    } finally { Pop-Location }
}
& .\scripts\start-local.ps1 -FrontendPath tmp/trivio/frontend
~~~

Sign in again after deployment. The gateway and user service now require a session ID in the access token and an active Redis session. The gateway and user service must share Redis and JWT configuration. Earlier tokens lack the session ID. Password changes and completed resets revoke all sessions for that account.

## Customer workflows

- `/account` shows the next confirmed boarding. Profile edits update the name and invalidate the cached profile. Email is read-only. Account closure and changes to verified email are unavailable.
- `/account/passengers` saves travelers by authenticated owner. Selecting a traveler copies name, age and gender into the editable checkout form. Review the age on each trip. The issued record keeps its own passenger data and seat assignment.
- `/account/security` shows linked sign-in methods and active sessions. Password accounts can change their password or use `/forgot-password`. Google-only accounts use Google recovery. Recovery codes are separate from signup codes, expire and can only be consumed once.
- `/account/preferences` saves the initial berth filter, English or Hindi document labels and booking confirmation email preference. Security, cancellation and failure messages remain enabled. The rest of the interface remains in English.
- `/bookings` supports paginated station, train and reference search with time and status filters. Details link to `/bookings/:bookingId/ticket` for confirmed journeys and `/bookings/:bookingId/receipt` for recorded payments. The browser print dialog supports PDF output. The development records are invalid for travel.

## Verification

~~~powershell
node scripts/smoke-local.js
node --test admin-service/test/railway.test.js booking-service/test/journey.test.js booking-service/test/cancellation.test.js payment-service/test/*.test.js search-service/test/departures.test.js scripts/check-env.test.js notification-service/test/cancellation.test.js
Push-Location user-service
try { node --test test/local-google.js test/local-otp.js test/local-account.js } finally { Pop-Location }
Push-Location booking-service
try {
    node --test test/local-booking.js
    foreach ($variant in 'TEST_EXPIRED_HOLD','TEST_REJECTED_REFUND') {
        Set-Item "Env:$variant" '1'
        try { node --test test/local-booking.js } finally { Remove-Item "Env:$variant" }
    }
} finally { Pop-Location }
npm.cmd --prefix tmp/trivio/frontend test
npm.cmd --prefix tmp/trivio/frontend run build
~~~

The local run passed 22 backend unit checks, three identity and account integration tests, three booking scenarios, the stack smoke test, 18 frontend tests and the production build. Disposable users exercised cross-account restrictions and revocation. The booking test used train 12196 from Jaipur to Bharatpur and edited a saved traveler after confirmation. The original passenger and seat remained intact. The existing captured and refunded Test Mode bookings both returned their receipts.

External identity, recovery mail delivery and payment responses were simulated in the relevant automated tests. Browser print layout, physical mobile devices and delivery of the new reset email still need manual verification. Public Razorpay callbacks and simulated provider failure remain deferred.
