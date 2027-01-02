# TRIVIO railway booking platform

**[Start here](START_HERE.md)** for Windows setup, daily startup, verification and shutdown. Use the integrated project root containing both `frontend` and `scripts`.

TRIVIO supports journey search, dated availability, reservations, seat offers, passenger profiles, payments, cancellation and refunds. Staff roles cover support, operations, finance and administration. Running updates come from Operations staff. The included timetable, quotas and fares are demonstration data.

| Component | Development port | Responsibility |
| --- | --- | --- |
| React and Vite | 3000 | Passenger and staff interfaces |
| API gateway | 4000 | Routing, access control, throttling and diagnostics |
| User | 4001 | Accounts, sessions, profiles and saved passengers |
| Search | 4002 | Elasticsearch journey projections |
| Admin | 4003 | Stations, trains, schedules and running updates |
| Notification | Worker | Kafka notifications and mail |
| Booking | 4005 | Reservations, PNRs and changes |
| Payment | 4006 | Razorpay Test Mode orders, callbacks and refunds |
| Inventory | 4007 | Segment availability, seat allocation and queues |

PostgreSQL stores service data. Redis supports sessions and seat locks. Kafka distributes events across services. The isolated Docker demo exposes only HTTPS on the loopback interface.

## Maintainer guides

- [Setup, start and stop](START_HERE.md)
- [Container deployment](DEPLOYMENT.md)
- [Live log viewer](START_HERE.md#watch-live-requests) and [monitoring and incident response](OPERATIONS.md)
- [Tests, packaging and rollback](RELEASE.md)
- [Final verification and remaining limits](FINAL_REPORT.md)

This is a local development and test release. Live ticket sales require an authorized railway data source, reviewed operational policies and staging validation.
