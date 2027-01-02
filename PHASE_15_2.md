# Phase 15.2 - Local payment verification

The branch phase-15.2 starts from release/v1.0 at fc7c396. No public endpoint was available, so the provider, mail and callback source were simulated locally. No public webhook, charge, external refund, email or deployment was initiated.

## Recovery changes

The payment service records a refund reservation before contacting Razorpay. A connection timeout can leave money reserved locally without the provider refund ID. The previous worker skipped these records. With PAYMENT_RECONCILIATION=true, the worker now includes captured and partially refunded orders with unresolved reservations.

After a one-minute grace period, the worker looks up the original receipt in the [provider refund history](https://razorpay.com/docs/api/refunds/fetch-multiple-refund-payment/). It checks the payment ID, currency, amount in the smallest currency unit, status and receipt. It pages through up to ten pages of 100 entries. A full final page, conflicting receipt, malformed page or mismatched record requires review. A missing receipt match leaves the amount reserved for later checks. The worker does not initiate a new refund.

The original response and recovery worker take the same order lock. A successful recovery writes REFUND_RECOVERED once. The service then uses the normal completion or failure handler. A delayed captured callback for the same payment after a refund cannot reopen it. Inconsistent payment failure messages are rejected.

## Verified locally

- 49 backend and release tests passed. Coverage includes authorization followed by failure, delayed capture, conflicting captures, repeated events, mismatched amounts and currency, paged refund lookup and ambiguous receipt rejection.
- The PostgreSQL partial-refund test simulated a lost response and two concurrent recovery workers. One recovery was recorded. The same request returned the original refund ID without a second provider submission.
- The Finance test rejected an incomplete provider history, then admitted exactly one of two retries after confirmed failure. The losing claim produced the expected unique constraint conflict. A stale failure did not undo the completed refund.
- All 21 migrations applied to five temporary databases. Both refund tests passed again on the fresh payment database. The CI workflow includes these checks. Hosted CI was not run.
- Chrome exercised checkout, ticket, cancellation and a completed full refund. Edge exercised a declined payment. Both released the seat. Valid, tampered and missing signatures were checked at the gateway. The loopback relay rejected a bad signature and forwarded six valid deliveries covering capture, decline and refund completion twice each. The test observed one payment outcome per order, one completed refund and three simulated notifications.
- The test databases and topics were removed. Temporary local environment copies were removed. The release worktree reused installed service dependencies during validation.

## Repeat the checks

Follow the [release guide](RELEASE.md) for installation and development configuration. Use local Docker dependencies and a seeded demo railway. Leave the application ports free for the browser runner. Set TEST_POSTGRES_URL to the loopback /postgres maintenance database using a role that can create databases.

```powershell
node --test --test-concurrency=2 "scripts/*.test.js" "*-service/test/*.test.js"
node scripts/verify-migrations.js --payment-tests
node scripts/test-local-journey.js
```

## Staging still required

Once an approved public HTTPS destination is available, verify Test Mode delivery at /api/payments/webhooks/razorpay using a separate webhook secret. Confirm actual provider declines, delayed capture and refund outcomes against the provider dashboard, order and audit records, booking state and seat availability. Check for an existing provider refund before any manual action. Keep live payments disabled until those checks pass. No changes were merged into release/v1.0 or main.
