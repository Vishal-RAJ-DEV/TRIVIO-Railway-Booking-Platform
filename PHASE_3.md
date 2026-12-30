# Phase 3 · Train discovery and payment recovery

Pair backend `phase-3` (based on `phase-2`) with `feat/trivio-ui-auth-integration`. The checked-in frontend on the backend branch is an older client. See [local setup](PHASE_2.md). No new migrations are required. Start with the paired frontend and refresh the demo schedule window using the existing admin seed when needed.

## Passenger journey

- Home shortcuts use NDLS–MMCT, JP–AF and MAS–SBC. The search URL retains the boarding date, route, sort and filters. A train page needs the train ID plus the schedule, station codes and boarding date in the query.
- GET `/api/search/departures?from=NDLS&to=MMCT&date=YYYY-MM-DD` uses the India boarding date. A seven-day comparison includes the requested day. Only upcoming active departures in route order are shown. Search and booking share the clock rollover logic. The seat URL still uses the train origin date and station IDs to validate the schedule after login.
- The search service uses `INVENTORY_SERVICE_URL` and the internal POST `/schedules/segments` for berth counts and minimum available prices. A missing inventory result gives unknown availability. Zero means sold out. No matching departure means no upcoming service. An inventory check never reserves a berth.
- The current search reads up to 50 matching train documents. Add pagination before expanding beyond that size. Seeded prices are flat INR per seat. Eight-berth bays appear only for matching numbered layouts. Explicit multi-day stop offsets, coach IDs and classes remain future schema work.

## Payment recovery

The existing payment audit outbox retries pending events. Set `PAYMENT_RECONCILIATION=true` in payment-service only in a configured provider environment. The default is off. Every minute the worker examines up to 20 orders untouched for at least a minute. It checks created and failed orders from the last seven days and pending refunds of any age. It reads provider records and reuses validated payment and refund transitions. It does not submit refunds or create charges.

A verified capture can supersede a failed payment attempt. Closed bookings stay closed. Failed refunds and late payments need review. A schedule cancellation retains its reason and reports a refund amount only after successful initiation. Missing provider IDs, multiple captures, unresolved initiation failures and older orders need operator follow-up. Verify real callbacks, reconciliation, broker disruption and mail delivery on an isolated sandbox before release.

## Verification

~~~powershell
node --test admin-service/test/railway.test.js booking-service/test/journey.test.js payment-service/test/payment.test.js search-service/test/departures.test.js booking-service/test/cancellation.test.js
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
~~~

The local run used PostgreSQL, Redis, Kafka and Elasticsearch. The smoke test checked an overlapping and adjacent segment during a hold and the same train boarding at Ratlam after midnight. Booking tests used simulated payment and notification clients. Payment tests simulated provider responses and a broker failure. The Chrome check covered the home page, a 320 px search, the timetable and guest login redirect. Train 12952 left New Delhi at 16:55 on 31 December 2026 and arrived at Mumbai Central at 08:35 the next day. Authenticated checkout was tested with React Testing Library and simulated responses.

Paired frontend commit 9ab4a3e.
