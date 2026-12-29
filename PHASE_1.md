# Phase 1 · Local railway booking

Backend branch `phase-1` starts from TRIVIO commit `3b2e5d9`. Keep frontend code changes on `feat/trivio-ui-auth-integration`.

## Start on Windows

Run from the repository root with Docker Desktop running and Node 22.21 or compatible installed. Compose hosts infrastructure. Node runs the application services and Vite on the host. Use only local development credentials.

1. Run `docker compose up -d` and `docker compose port postgres 5432`. This machine maps PostgreSQL to host port 5433. Check the actual host port before configuring DATABASE_URL in each service.
2. On a fresh checkout install each package with `npm ci` in its directory. Supply the service .env files from .env.example with local credentials. Use matching access token settings for user and gateway and matching internal service keys. Configure SendGrid in notification-service. Never commit credentials.
3. PostgreSQL needs admin_service_database, booking_service_database, inventory_service_database, payment_service_database and user_service_database. In each respective service run `npx prisma generate` and `npx prisma migrate deploy` against its own database. The migration files are the existing local initial migrations. Do not reset a populated database. Inspect migration history before applying to a different installation.
4. Run `.\scripts\start-local.ps1`. The script creates missing project topics and waits for Elasticsearch. It preserves indexes, uses Kafka 9093 and routes booking and payment to 4005 and 4006. Logs and PID files are under ignored logs/. Rerun to launch stopped processes. Notification runs as a Kafka worker. Check notification-service.log for readiness.
5. After services are ready, run `npm --prefix admin-service run seed`. Wait for inventory and search consumers to finish. Open [TRIVIO](http://localhost:3000). Try NDLS to MMCT, JP to AF or MAS to SBC tomorrow.
6. Run the checks below. To stop local applications, stop only the Node processes identified in the logs after confirming their identities. Use `docker compose stop` for the project infrastructure.

## Seed behavior

The admin service creates missing stations, trains, routes and the next 14 departure dates starting tomorrow in India. Existing train numbers and routes are checked before reuse. Existing schedules, including cancellations, are skipped. Reruns on the same day add no duplicates. The next day a rerun extends the window. It never truncates tables or rewrites tickets. The rolling window uses the date of departure at the origin, including for overnight journeys.

The seed waits for the route in search before sending schedule events. Kafka consumers populate inventory and Elasticsearch asynchronously. If event delivery fails after a database write, check the relevant consumer logs and replay missing events before relying on search. The seed does not repair missing projections for existing schedules.

Six daily services use selected timetable stops. The 72-berth coach per train, flat demo fares, availability and dates are local fixtures. They do not represent live railway inventory. Timetable references include [12951](https://www.confirmtkt.com/train-schedule/12951), [12952](https://www.confirmtkt.com/train-schedule/12952), [12607](https://www.confirmtkt.com/train-schedule/12607), [12608](https://www.confirmtkt.com/train-schedule/12608), [12195](https://www.confirmtkt.com/train-schedule/12195) and [12196](https://www.confirmtkt.com/train-schedule/12196).

## Checks

- `npm --prefix admin-service test` checks the calendar, train and route fixtures without a database.
- `node scripts/smoke-local.js` checks service health, Vite proxy, gateway, search, inventory, login, profile, admin denial and booking history. It inserts a random temporary local account, logs out and removes that account. It also holds and releases one seat. The profile cache can remain until its normal TTL.
- From booking-service run `node --test test/local-booking.js` with the seeded local stack. It uses real booking PostgreSQL, Redis, inventory and station lookups. The test process substitutes payment, user lookup and outgoing notification calls, confirms a booking twice, checks station names, cancels and verifies seat release. It removes its own cancelled fixture. It does not verify provider checkout, payment webhooks, OTP delivery or actual refunds.

No permanent test passwords or admin grants are seeded. For full external testing supply valid provider test settings in the local service environments. Configure a known existing account ID in the gateway ADMIN_USER_IDS to test privileged administration.
