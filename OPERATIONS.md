# Host monitoring and incident checks

Run from the integrated project directory with the same Docker context, Compose version and local configuration as the launcher.

## Local log storage

The [local monitoring commands](START_HERE.md#watch-live-requests) follow the nine processes managed by the Windows launcher. Restart those processes once after upgrading. Each stdout stream uses `logs/<service>.log` and stderr uses `logs/<service>.error.log`. The service owns both writers. The viewer can be closed at any time. Files persist across restarts. The newest compressed archive is `.1.gz`, followed by `.2.gz` through `.4.gz`. Open them with a gzip reader.

| Setting | Managed application logs |
| --- | --- |
| Rotation | Before a write would exceed 10 MiB. An oversized individual entry is replaced with a notice |
| Retention | One active file plus up to four gzip archives per stream |
| Cleanup | On startup and hourly while running. Files last written over seven days ago expire. Older active files are rotated even under light usage |
| Scope | Only the named streams and their numbered archives. Process records, manual exports and test reports are separate |
| Git | All logs directories are ignored |

The age limit applies to files by last write time. When stopped, cleanup resumes on the next start. A stream may rotate earlier under load. With nine processes and two streams each the total uncompressed allowance is approximately 900 MiB, excluding temporary compression space. The monitor follows active files across rotation. It does not replay gzip archives. Standalone Search development runs use the same limits for `search-service/logs/combined.log` and `error.log`. Managed runs avoid those duplicate writes.

Tracing records route templates, target services, status, timing, topic names and Prisma operation names. It omits request bodies, SQL and query parameters from trace events. Existing application messages and stack traces may contain sensitive information. Keep raw logs private. This monitor does not trace raw Redis commands, Elasticsearch internals or provider-side work.

Docker uses its own JSON log driver with 10 MB segments, five files and compression for newly created containers. Docker enforces size and count only. Existing containers keep their old settings after `docker compose start`. During a maintenance window, stop local servers and use `docker compose up -d postgres redis zookeeper kafka elasticsearch` to apply changed Compose settings. Verify with `docker inspect postgres --format '{{json .HostConfig.LogConfig}}'`. Keep existing volumes. The separate host health monitor below has its own history limits.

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
