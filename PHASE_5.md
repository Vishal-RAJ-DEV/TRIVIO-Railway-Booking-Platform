# Phase 5 · Staff operations

Backend branch `phase-5` starts at Phase 4 commit `b057dab`. Pair it with frontend commit `c226876` on `feat/trivio-ui-auth-integration`. Neither branch has been merged into main.

## Using the staff workspace

Sign in with a staff account and open **Admin** at `/admin`. The gateway checks the current account and permission on each request. Passenger accounts have no staff permissions.

| Role | Available actions |
| --- | --- |
| Support | Find users by name, ID or exact email. See masked emails, related bookings, journey and payment history, and add internal booking notes. |
| Operations | Manage stations, trains, routes and schedules. Review seat availability, status and affected bookings before cancelling a departure. |
| Finance | Review payment and refund queues, compare booking state and retry eligible refunds. |
| Administrator | All staff functions, audit history, role changes, suspension, restoration and session revocation. |

The configured administrators are protected from staff account changes. Staff cannot modify their own access. Changing roles or suspension status revokes existing sessions. Suspended accounts cannot start a new session.

Each staff write requires a reason of 3–500 characters. Avoid personal or payment details in reasons and notes. The gateway records the attempt before dispatch. Administrators can search the audit view by actor ID, target, action or reason. Successful booking notes appear on the booking. Denied and failed attempts stay in audit history.

## Local setup

- The gateway needs the same `INTERNAL_SERVICE_KEY` as the services. The ignored local gateway environment was updated. Keep this value on the server. Set `ADMIN_USER_IDS` to protect bootstrap administrators. An empty list leaves assigned database roles in effect.
- The user and admin databases now contain `AccountAccess` and `StaffAction`. Both migrations were applied locally. For another installation, run `npx prisma migrate deploy` and `npx prisma generate` in each of `user-service` and `admin-service` before starting the updated services together.
- Run `node scripts/check-env.js tmp/trivio/frontend --integrations` and then `./scripts/start-local.ps1 -FrontendPath tmp/trivio/frontend` from PowerShell with the local dependencies running. Use the gateway for booking and staff requests.

## Checks performed locally

| Check | Result |
| --- | --- |
| Backend unit suites covering railway, journey, cancellation, payment, staff retry, search, configuration and notifications | 23 passed |
| Frontend tests and production build | 3 Node tests and 20 Vitest tests passed. Build passed. |
| Gateway smoke test | Health, search, login, profile, passenger denial, booking history and seat overlap checks passed. |
| User service integration | Account, Google, OTP and staff tests passed. Staff coverage included four roles and a passenger, masked data, protected access, suspension, session invalidation, notes and audit outcomes. |
| Local booking integration | Normal booking, expired hold and rejected refund passed with local inventory and simulated payment and notification dependencies. |

Run `node scripts/smoke-local.js` from the root. Run `node --test test/local-staff.js test/local-account.js test/local-google.js test/local-otp.js` from user-service and `node --test test/local-booking.js` from booking-service. Repeat the booking test with `TEST_EXPIRED_HOLD=1` and `TEST_REJECTED_REFUND=1` separately. Run `npm test` and `npm run build` from the paired frontend.

Temporary accounts and the synthetic booking were removed. Their audit entries remain. Repeated tests reached the local 100-request IP limit. The expanded staff test passed with a process-only limit of 200. The gateway was stopped afterward and saved rate limits were unchanged.

## Operational limits

- Review PENDING or REVIEW audit records against service state before repeating a write. A timeout can leave the outcome unknown. Audit and downstream writes use separate databases.
- Schedule cancellation rechecks active booking counts and rejects transitional bookings. This is a point-in-time check across services. No real departure was cancelled during verification.
- Refund retries require a matching cancelled booking, captured payment and provider reconciliation. Ambiguous submissions keep their retry claim. Concurrency and timeout tests used a simulated provider. No real refund was submitted. External webhook delivery and provider-side failure simulation remain deferred.
- UI tests ran in jsdom. Manual staff browser checks and a full sandbox refund retry remain release checks.
