# Phase 3.1 · Local integration checks

Pair backend `phase-3.1` with `feat/trivio-ui-auth-integration`. Keep service credentials in ignored local environment files. Only the Google client ID belongs in the frontend. Admin access uses the verified local user's database ID in the gateway's `ADMIN_USER_IDS`.

## Starting locally

With Docker Compose dependencies running and service dependencies installed, run these commands from the backend root.

~~~powershell
node scripts/check-env.js tmp/trivio/frontend --integrations
.\scripts\start-local.ps1 -FrontendPath tmp/trivio/frontend
node scripts/smoke-local.js
node scripts/check-webhook.js
node --test scripts/check-env.test.js scripts/test-local-relay.js payment-service/test/signature.test.js
Push-Location user-service
try { node --test test/local-google.js test/local-otp.js } finally { Pop-Location }
~~~

The launcher checks local service files before starting processes. The optional integration check adds matching Google IDs, mail configuration, Razorpay test credentials and reconciliation. It checks configuration only. Refresh running processes after environment changes. Keep automatic search index recreation disabled. See [Phase 3](PHASE_3.md) for booking, expired hold and frontend test commands.

## Verified locally

- The Google account could load the admin workspace and seeded train records. The smoke test denied access to a regular account.
- Registration verified a disposable alias with an in-memory OTP and removed the account. The recipient confirmed delivery of all four messages covering OTP, welcome, booking and cancellation. The browser cancellation also produced an accepted email.
- The provider accepted a test order and returned its payment list. The frontend held a berth for train 12952, resumed Razorpay Test Mode and cancelled the unpaid booking. The seat returned to available with zero segment locks. The cancelled journey remains in history.
- Local signed probes passed through the gateway. Altered and unsigned requests failed. The temporary relay test used loopback and checked path, size, content type and signature restrictions. Provider capture, refund and external callback delivery remain unverified.

## Recovery without public callbacks

The paired UI commit `810f928` releases a stalled checkout script after 20 seconds and lets the customer retry. The booking service checks the hold again before opening the payment form. When payment reconciliation is enabled, the payment worker polls Razorpay for unresolved orders and refunds. An authorized payment that subsequently fails can now be resolved by polling. The order ID, payment ID, currency and amount must match. A failure from another attempt cannot close the authorized order.

Automated tests use simulated provider responses for failure after authorization, capture after failure, multiple captures requiring review, mismatched refund IDs and repeated refund processing. Run `node --test payment-service/test/*.test.js` and `npm.cmd --prefix tmp/trivio/frontend test` to repeat them.

## Outstanding provider checks

The public tunnel was blocked by automatic approval review. No webhook was registered. The loopback relay in `scripts/webhook-relay.js` accepts only signed Test Mode JSON at `/api/payments/webhooks/razorpay`. It is off by default. A reachable, approved HTTPS endpoint is still needed to receive provider events. Use only Razorpay Test Mode and the separate webhook secret. Subscribe to payment authorized, captured and failed plus refund created, processed and failed. Disable any temporary registration before retiring its endpoint.

Verify successful and failed test checkout, delivery of the corresponding signed events, cancellation after capture and refund reconciliation before declaring provider testing complete. Never enable live payments for these tests.
