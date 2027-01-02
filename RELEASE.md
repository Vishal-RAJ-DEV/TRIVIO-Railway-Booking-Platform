# TRIVIO release guide

## Scope

The source archive is a local demo release candidate. The API gateway and seven services run on Node. Docker Compose supplies development infrastructure. Vite serves the paired React app. The Compose file contains development credentials. Keep these services on a trusted development machine.

## Reproduce the source package

From the Git repository, use Git 2.47.1 and Node 22.21.0 or compatible versions. From a Git checkout of release/v1.0, run the following.

```powershell
node scripts/release.js
```

The default packages HEAD from one checkout. No sibling worktrees or source branches are required. The manifest records that same commit for both backend and frontend. For an older two-branch release, supply both commit IDs. In that mode the command checks for an exact backend match outside frontend/ and an exact UI match inside it. It packages committed files only and refuses to overwrite an existing release. Pass the two full commit IDs from the manifest to reproduce an older release. Keep the ZIP and JSON manifest together. Compare the ZIP digest with the manifest from a trusted source.

```powershell
Get-FileHash -Algorithm SHA256 <archive-path>
```

For the remaining steps, extract the ZIP and open its trivio directory. When using separate worktrees, substitute the UI worktree path for frontend and pass it with -FrontendPath to start-local.ps1.

## Container deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for TLS, the deployment launcher, private dependencies, isolated smoke tests and rollback.

## Development installation

1. Install Node 22.21.0, npm, Docker Desktop and PowerShell. Chrome and Edge are used for the browser tests. Run the following from the combined root.

```powershell
$folders = 'admin-service','api-gateway','booking-service','inventory-service','notification-service','payment-service','search-service','user-service','frontend'
foreach ($folder in $folders) {
    npm ci --prefix $folder
    if ($LASTEXITCODE) { throw "Install failed in $folder" }
    if (!(Test-Path "$folder/.env")) { Copy-Item "$folder/.env.example" "$folder/.env" }
}
docker compose up -d
docker compose port postgres 5432
```

2. Edit each local .env. Match the actual PostgreSQL port. The archived Compose file defaults to 5432 and the original development machine uses 5433. Connect to Kafka on localhost port 9093 and Elasticsearch on port 9200. Set ES_RECREATE_INDICES=false. Use one shared internal key across callers and distinct access, refresh and OTP secrets. Match the gateway and user service JWT settings and Redis endpoint. Allow http://localhost:3000 in local browser origins.
3. Place the same Google client ID in the user service and frontend and register the browser origin. Configure the verified SendGrid sender and restricted mail key only in notification-service. Configure the Razorpay Test Mode ID, API secret and separate webhook secret in payment-service. Set PAYMENT_RECONCILIATION=true there for provider tests. Use the verified user's database ID for ADMIN_USER_IDS. Never put private keys in a VITE_ variable. The environment checker compares local settings without authenticating to providers.
4. Create the five PostgreSQL databases if absent. Their names are admin_service_database, booking_service_database, inventory_service_database, payment_service_database and user_service_database. Check each service's DATABASE_URL. Back up existing data and inspect migration history before upgrading a populated database. Never reset a shared database to resolve migration drift.

```powershell
node scripts/check-env.js frontend --integrations
if ($LASTEXITCODE) { throw 'Resolve the settings above before continuing' }
foreach ($service in 'admin','inventory','booking','payment','user') {
    Push-Location "$service-service"
    try {
        npx --no-install prisma generate
        if ($LASTEXITCODE) { throw "Generation failed for $service" }
        npx --no-install prisma migrate deploy
        if ($LASTEXITCODE) { throw "Migration failed for $service" }
    } finally { Pop-Location }
}
.\scripts\start-local.ps1
```

5. Wait for the inventory, search and notification consumers to report readiness in logs. Run `npm --prefix admin-service run seed` to populate the rolling demo schedule. Allow time for Kafka consumers to populate inventory and search. Open [TRIVIO](http://localhost:3000) and search NDLS to MMCT. Review the [seeding notes](PHASE_1.md) before refreshing a populated environment. The timetable and staff-provided running updates are demonstration data.

## Verification

- With dependencies installed, run `node --test "scripts/*.test.js" "*-service/test/*.test.js"`, `npm --prefix frontend test` and `npm --prefix frontend run test:browser`. The browser command includes the production build.
- To replay migrations on fresh databases, provide TEST_POSTGRES_URL for the local /postgres maintenance database using a role with database creation rights. Run `node scripts/verify-migrations.js`. Add `--payment-tests` to exercise concurrent refunds, response loss and Finance retries on the freshly migrated payment database. The verifier creates random database names and drops only the databases it creates.
- With the seeded application running, use `node scripts/smoke-local.js` and run `node --test test/local-staff.js` from user-service. The staff test creates temporary accounts and exercises administrative actions. Use a dedicated local environment. Check the gateway rate limit before repeating tests.
- Stop application Node processes before running `node scripts/test-local-journey.js`. Keep Docker running. This test uses synthetic payment credentials, local signed callbacks, simulated email delivery and the existing local railway inventory. See [Phase 13](PHASE_13.md).
- For manual shutdown, match each logs/*.pid.log file to the corresponding Node process and start time before stopping it. Stop only those application processes. Use `docker compose stop` if this project's infrastructure can also stop. Preserve volumes.

## Production approval and rollback

1. Use a separately secured staging environment with private databases, TLS, secret management, restricted origins and protected operator accounts. Confirm provider settings and callback reachability on the deployed host. Validate signed Test Mode success, decline, duplicate delivery, delayed capture, failed and retried refunds, email and Google login. Compare provider records to booking and payment audit records.
2. Resolve the operator's railway data rights, seat allocation rules, fare and refund policy, privacy retention and support procedures. Check the real timetable source, monitoring, alerts, backup restore, capacity and accessibility on target devices. Obtain explicit release approval before live transactions or deployment.
3. Preserve the previous application artifact and deployment configuration. Before migrations record database backups, migration state and Kafka offsets. For rollback, stop new checkouts and pause affected workers, reconcile open payments and seat holds, then restore the previous application only if schema compatibility is confirmed. If schemas are incompatible, plan a reviewed forward fix or coordinated restore and event replay. Reconcile provider transactions again and repeat smoke checks before reopening.
