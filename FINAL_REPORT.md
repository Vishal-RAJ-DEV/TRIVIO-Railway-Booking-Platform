# TRIVIO final local release

Start with [the Windows instructions](START_HERE.md). The packaged source contains the integrated frontend, gateway, seven backend services, database migrations, seed, test suites and deployment tooling. It is intended for local development and demonstrations. No live rail operator or production payment service is connected by the release.

## Phase 16 monitoring update

Run [the local viewer](START_HERE.md#watch-live-requests) from a second PowerShell window. [Operations](OPERATIONS.md#local-log-storage) explains retention and Docker settings. The latest backend and release suite passed 59 tests, including live file replacement, gzip recovery, the 10 MiB threshold, expiry, filtering and parallel trace isolation. The earlier release results below describe the baseline.

Live verification linked a journey search from the gateway through search and inventory to a Prisma call. Error-only monitoring showed the denied anonymous profile request and excluded the successful health check. Ctrl+C left the gateway running. Isolated Chrome and Edge checkout tests passed again with tracing enabled. Five gateway request IDs continued into Kafka events. Both Compose configurations were rendered and checked. Existing development containers were started and stopped without recreation, so their original Docker logging settings remain until recreated.

## Verification

| Area | Local result |
| --- | --- |
| Backend and release tooling | 54 tests passed, including a repeat after cleanup |
| Frontend | 3 checkout tests and 40 Vitest tests passed. Vite built the production bundle after cleanup |
| Database | 21 migrations replayed across five temporary databases. Both refund recovery tests passed |
| Browser accessibility | Chrome checked layouts at 320 and 640 pixels, accessibility rules, reload, keyboard navigation and modal focus |
| Checkout and cancellation | Chrome resumed checkout, confirmed the ticket, cancelled it, displayed a completed refund and verified seat release |
| Decline | Edge verified a failed payment and seat release |
| Delivery | The local relay accepted six signed deliveries including replays. Altered and unsigned webhook checks passed. Simulated confirmation, cancellation and failure messages were verified |
| Windows lifecycle | All nine Node processes launched. The website and gateway responded. Shutdown stopped all nine, tolerated a second stop and ignored a stale process identity |
| Docker | Earlier deployment testing verified 13 healthy containers, restart persistence, 98 seeded schedules, 72 seats on the sample journey, outage detection and recovery |

The first Chrome checkout navigation timed out while other checks were running. The complete journey suite passed in isolation without changing assertions. Local testing reused installed service dependencies. Provider credentials were simulated for the journey suite. The journey fixtures were removed, and the application and Docker services were stopped with volumes preserved.

## Source cleanup

The release keeps one integrated frontend. Four unused UI modules, an unused search middleware, a redundant shared helper and an empty placeholder were removed. Historical phase reports remain available in Git. Service-specific migration locks, package locks and required runtime modules are retained. The archive excludes private environment files, generated credentials, logs, dependency directories, build output and other worktrees.

## Before public deployment

- Configure approved staging HTTPS and verify actual Razorpay Test Mode delivery, provider declines, delayed captures, refunds, Google sign-in and email delivery. Local signed requests cannot verify public reachability.
- Connect monitoring to an approved scheduler and alert receiver. Exercise backup restoration, rollback, capacity and accessibility on target devices. Hosted CI was not run during this local release.
- Obtain authorization for railway data and operations. Review demo quotas, priority offers, cancellation rules, age-based concessions, privacy and access controls before live sales.

See [release and rollback](RELEASE.md), [deployment](DEPLOYMENT.md) and [operations](OPERATIONS.md).
