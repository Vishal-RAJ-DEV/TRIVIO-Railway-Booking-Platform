# Phase 12 — Reliability and performance

The backend branch `phase-12` starts from Phase 11 at `a003c14`. Backend code is at `2eaf47e`. Use `feat/trivio-ui-auth-integration` at `f9b022d` for the matching UI. The branches remain separate.

## What changed

- The gateway verifies the expected JWT algorithm, access-token expiry, identity and active session. Session verification outages return 503. Production startup requires distinct, explicit JWT_ACCESS_SECRET, JWT_REFRESH_SECRET and INTERNAL_SERVICE_KEY values. The user service additionally requires OTP_HMAC_SECRET. Keep corresponding values consistent between services.
- Invalid JSON receives 400 and oversized requests receive 413. JSON and form bodies use a 1 MB limit. The existing signed Razorpay webhook continues to use its raw 10 MB limit.
- Gateway admission uses one atomic Redis sliding window per configured key. It uses the Redis clock and endpoint templates. Rejections do not add entries or postpone expiry. Redis admission failures return 503. This deliberately prioritizes enforcement over availability on rate-limited routes.
- Station autocomplete combines simultaneous lookups of the same normalized prefix and stores successful public results for 60 seconds. Station edits may take up to a minute to appear. Cache read/write failures are handled separately from rate limiting. No seat inventory, booking, fare or payment status was cached.
- Migration `20261231130000_history_indexes` adds indexes for account booking order and passenger lookup by booking. It was applied locally. For other environments run `npx prisma migrate deploy` and `npx prisma generate` in booking-service. No production speedup has been measured.
- The gateway counts 5xx responses as circuit failures. It allows a single recovery probe after a cooldown. Shared HTTP logging records request IDs, route templates, response status and duration. Gateway IDs are passed to proxied and staff calls. Query strings, path values and request bodies are omitted from these request logs. Email delivery logs no longer print recipient addresses.
- The shared Kafka wrapper makes up to three handler attempts with bounded delays and heartbeats. Malformed JSON goes directly to the dead-letter topic. A failed dead-letter publish propagates the failure instead of reporting success. Delivery can repeat. Consumers still need idempotent side effects. Dead-letter records contain original payloads and need restricted access and retention controls.

## Operator view

Administrators can open `/admin/diagnostics` and refresh totals, latency, throttling, cache counters and circuit state. Both the diagnostics API and the existing circuit endpoint require audit.read. Metrics cover this gateway process since restart. They do not provide historical monitoring, health probes, cross-instance aggregation, external alerting or a central log archive.

## Verification

- The local environment check and 45 backend tests passed, including the new dependency-free `node --test scripts/reliability.test.js` suite added to CI.
- From api-gateway, `node --test test/local-limits.js` passed both tests. A unique local Redis key admitted 5 of 20 simultaneous requests under a five-request policy. The others returned 429 with retry information. A simulated upstream verified single-probe recovery.
- `node --test scripts/local-event-recovery.js` passed against local Kafka on port 9093. The test created and removed its own temporary topics. It checked transient recovery, a parked record with source coordinates and continued processing. The failed producer path was tested separately with a simulated error.
- With the local stack running, `TEST_CONTENTION=1` and `node scripts/smoke-local.js` verified seven HTTP services, station lookup, authentication, history and journey overlap. Twelve simultaneous requests for the same seat and segment produced one hold and eleven conflicts after client retries. The test verified release and availability. The run took 1,907 ms for the contention block including checks and cleanup. This checks local consistency. Production capacity remains unmeasured.
- From user-service, `node --test test/local-staff.js` passed with temporary accounts. It included passenger and Support denials plus Administrator diagnostics access.
- The paired frontend passed 43 tests (3 Node and 40 Vitest). The production build and Chrome fixture checks passed on 16 routes at 320 and 640 px, including diagnostics, keyboard navigation, print-mode visibility and automated accessibility checks.

The application processes started for validation were stopped. Existing Docker dependencies were left running. No real payments, external emails or public webhook changes were made. Production load measurements, external monitoring and provider-side release checks remain outstanding.
