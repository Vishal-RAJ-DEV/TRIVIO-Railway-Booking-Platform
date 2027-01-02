# TRIVIO release guide

## Scope

The source archive is a local demo release candidate. The API gateway and seven services run on Node. Docker Compose supplies development infrastructure. Vite serves the paired React app. The Compose file contains development credentials. Keep these services on a trusted development machine.

## Reproduce the source package

From the Git repository, use Git 2.47.1 and Node 22.21.0 or compatible versions. Run from the integrated Git checkout.

```powershell
node scripts/release.js
```

The default packages HEAD from one checkout. No sibling worktrees or source branches are required. The manifest records that same commit for both backend and frontend. For an older two-branch release, supply both commit IDs. In that mode the command checks for an exact backend match outside frontend/ and an exact UI match inside it. It packages committed files only and refuses to overwrite an existing release. Pass the two full commit IDs from the manifest to reproduce an older release. Keep the ZIP and JSON manifest together. Compare the ZIP digest with the manifest from a trusted source.

```powershell
Get-FileHash -Algorithm SHA256 <archive-path>
```

For setup and daily use see [Start here](START_HERE.md).

## Container deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for TLS, the deployment launcher, private dependencies, isolated smoke tests and rollback.

## Verification

- With dependencies installed, run `node --test "scripts/*.test.js" "*-service/test/*.test.js"`, `npm --prefix frontend test` and `npm --prefix frontend run test:browser`. The browser command includes the production build.
- To replay migrations on fresh databases, provide TEST_POSTGRES_URL for the local /postgres maintenance database using a role with database creation rights. Run `node scripts/verify-migrations.js`. Add `--payment-tests` to exercise concurrent refunds, response loss and Finance retries on the freshly migrated payment database. The verifier creates random database names and drops only the databases it creates.
- With the seeded application running, use `node scripts/smoke-local.js` and run `node --test test/local-staff.js` from user-service. The staff test creates temporary accounts and exercises administrative actions. Use a dedicated local environment. Check the gateway rate limit before repeating tests.
- Stop application Node processes before running `node scripts/test-local-journey.js`. Keep Docker running. This test uses synthetic payment credentials, local signed callbacks, simulated email delivery and the existing local railway inventory.

## Provider checks

Use an approved public HTTPS staging URL ending in /api/payments/webhooks/razorpay and a separate webhook secret. Validate signed Test Mode delivery, delayed capture, declines and refunds against the provider dashboard, payment audit records, booking state and seat availability. Check for an existing provider refund before retrying. Local synthetic tests do not confirm provider delivery.

## Production approval and rollback

1. Use a separately secured staging environment with private databases, TLS, secret management, restricted origins and protected operator accounts. Confirm provider settings and callback reachability on the deployed host. Validate signed Test Mode success, decline, duplicate delivery, delayed capture, failed and retried refunds, email and Google login. Compare provider records to booking and payment audit records.
2. Resolve the operator's railway data rights, seat allocation rules, fare and refund policy, privacy retention and support procedures. Check the real timetable source, monitoring, alerts, backup restore, capacity and accessibility on target devices. Obtain explicit release approval before live transactions or deployment.
3. Preserve the previous application artifact and deployment configuration. Before migrations record database backups, migration state and Kafka offsets. For rollback, stop new checkouts and pause affected workers, reconcile open payments and seat holds, then restore the previous application only if schema compatibility is confirmed. If schemas are incompatible, plan a reviewed forward fix or coordinated restore and event replay. Reconcile provider transactions again and repeat smoke checks before reopening.
