# Phase 15.4 — Host monitoring and incident checks

Based on phase-15.3 at 7476f0d. Run from the integrated project directory with the same Docker context, Compose version and local configuration as the launcher.

## Operating the monitor

Run `node deploy/monitor.js demo` after the demo is ready. Use `node deploy/monitor.js staging` on the configured staging host. The staging origin must be reachable from that host with a trusted TLS chain. The demo trusts only its generated certificate.

Each invocation checks all expected Compose services including completion of the preparation job. It sends one anonymous HTTPS request to the protected profile route and expects HTTP 401 with the configured origin. The probe records time to response headers and flags certificates with seven days or less remaining. No user session, provider calls or test payment is required.

For ongoing checks, schedule one run every two minutes on the deployment host with overlapping runs disabled. Start after readiness and suspend during planned shutdowns. Forward nonzero exits and recovery events to the approved alert receiver. Alert separately if the scheduler misses two runs. This repository installs no persistent scheduler or external notification destination.

| Exit | Meaning | Response |
| --- | --- | --- |
| 0 | Healthy or first recovery after an alert | Check that the affected workflow also works before closing the incident. |
| 1 | Service, HTTPS, expiry or configuration problem | Check the issue names and follow the steps below. |
| 2 | Invalid invocation or inaccessible report history | Check mode, disk space and permissions. Preserve malformed history for investigation before moving it aside. |

The JSON lines in `logs/monitor-demo.jsonl` and `logs/monitor-staging.jsonl` rotate at 1 MiB with one previous file. Keep these files private. The monitor omits credentials, response bodies and container output. Application container logs use the existing Docker rotation policy. Treat raw application logs as sensitive.

## Incident response

1. For a service alert, inspect the exact project's container status and recent logs. Check Docker capacity, database availability, migrations, Kafka and search readiness before restarting. A missing, duplicated or starting container also triggers an alert. Keep volumes intact.
2. For HTTPS failures, verify the listener, DNS and certificate chain. Renew a certificate flagged for expiry and reload the web service. For an unexpected anonymous response, check routing, access controls, allowed origins and throttling. Stop rollout if the profile is accessible anonymously.
3. For booking and payment incidents, inspect staff diagnostics and reconcile provider records before retrying. Follow the [rollback guide](RELEASE.md). Do not replay a payment to test recovery.
4. Rerun the monitor and verify recovery. On the seeded local demo also run `node deploy/smoke.js --seeded`. A passing probe alone cannot prove checkout, mail delivery or all upstream dependencies work.

## Local verification

Eight tests passed across monitoring, release and deployment. The demo monitor detected startup delays and recovered. Stopping the isolated web container triggered service and HTTPS alerts. Restarting it restored HTTPS first, then the Docker health check passed and the monitor recorded recovery. The seeded smoke test passed including the signed webhook probe, altered and unsigned request rejection, overnight search, fare and 72 seats.

Removed 50 old test, build and empty logs. Repeated service modules and migration locks are runtime or build inputs and were retained. No live payment, remote staging, alert delivery, backup restoration or GitHub Actions run was attempted. The public provider checks and final main integration remain pending.
