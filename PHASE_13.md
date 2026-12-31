# Phase 13 - Booking integration and regression tests

Backend branch `phase-13` starts at Phase 12 (`0bdcaba`). Pair it with frontend commit `f65a242` on `feat/trivio-ui-auth-integration`. Both branches remain separate from main.

## Checkout fix

With the development router running, a successful hold returned HTTP 201 but clearing the seat store sometimes redirected the passenger to My Bookings. The booking form now records the destination before clearing the selection. The browser check requires the new booking detail page and reloads it before opening checkout.

## Running the local journeys

Start the project's Docker dependencies, keep the app ports free and use the development environment files. Install the service and UI dependencies, generate Prisma clients and seed the rolling NDLS-MMCT demo schedule. The run uses the sixth upcoming demo date and needs a free A1 seat, Chrome, Edge, local PostgreSQL database creation rights and Kafka topic management rights.

From the backend root with the paired worktree available, run

```powershell
node scripts/check-env.js tmp/trivio/frontend
node scripts/test-local-journey.js tmp/trivio/frontend
```

The runner applies the SQL migrations to new user, booking and payment databases. It starts the actual services, Vite and gateway. The account, booking, payment and email fixtures use unique Kafka topics. Login, rate limits and booking locks use scoped Redis keys. Admin, inventory, search and availability events use the existing local development infrastructure. Run against a disposable development railway dataset with no competing users. A real local inventory hold temporarily reduces availability.

The payment fixture supplies synthetic keys and replaces outbound Razorpay SDK calls. The browser supplies the simulated checkout result. Signed webhook requests pass through the local gateway and payment service. The notification service renders emails for a temporary recipient, and the fixture intercepts SendGrid delivery. No external payment or email credentials are required for this test.

On normal completion or assertion failure the runner stops its children, attempts to release unfinished holds and removes temporary resources. A forced process termination can interrupt cleanup. Inspect the run identifier printed at startup and its ignored service logs in `logs/` if troubleshooting.

## Coverage

- Chrome at 1280 x 850 covers search, login, seat selection, review, hold, reload, successful checkout, ticket, cancellation, full refund, receipt and seat release.
- Edge at 390 x 844 covers a declined checkout, failed booking and seat release.
- Each captured, failed and refund callback is delivered twice. The test expects one published payment outcome per order, one completed refund and one confirmation, cancellation and failure email each.

External Razorpay delivery over public HTTPS and a provider-generated decline remain unverified. These local tests do not establish production readiness or coverage of Safari, Firefox or physical phones.

## Local verification

The environment check, 45 backend tests, 3 frontend Node tests, 40 Vitest tests and production build passed. Chrome fixture checks covered 16 routes at 320 and 640 px, including automated accessibility, reload, keyboard navigation and focus checks.

The regular stack smoke test passed with seven healthy HTTP services. Twelve concurrent attempts at a single seat produced one successful hold and eleven conflicts, followed by release. The staff suite initially encountered HTTP 429 after several runs shared the local gateway limit. A clean Redis namespace with the same rate limits passed the passenger, Support, Operations, Finance and Administrator checks.

These results apply to the local working tree, which included pre-existing uncommitted changes to Compose, inventory, the user controller and the user lockfile. Those edits are outside the Phase 13 commits. Repeat validation from a clean combined release checkout before deployment.
