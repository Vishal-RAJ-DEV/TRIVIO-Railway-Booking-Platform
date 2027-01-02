# Start, work on and stop TRIVIO

Open Windows PowerShell in the folder containing this file, `scripts` and `frontend`. For the ZIP, extract it first and enter the inner `trivio` folder. Run each block in order. Stop on errors. Start Docker Desktop in Linux container mode and check the tools.

```powershell
node --version
npm --version
docker version
docker compose version
```

Use Node 22.21.0 or compatible, a recent Docker Compose supporting `up --wait` and `start_interval`, and Git for Windows with OpenSSL. Wait for Docker's server details before continuing. Use one mode at a time to conserve memory.

| Goal | Mode | Open |
| --- | --- | --- |
| Try search and the packaged website with isolated sample data | A | [HTTPS demo](https://localhost:8443) |
| Edit the app, use your existing databases, Google sign-in, email or Razorpay Test Mode | B | [Development website](http://localhost:3000) |

## A. Isolated Docker demo

### First run

```powershell
node deploy/demo.js
node deploy/launch.js demo check
node deploy/launch.js demo build
node deploy/launch.js demo up
node deploy/launch.js demo seed
node deploy/smoke.js --seeded
```

The first build downloads images and dependencies. The generator runs once per installation. Keep `tmp/deploy-demo` with its matching Docker volumes. If this project already has a generated demo, reuse its configuration in the original directory. Starting from another extracted copy with new credentials against existing `trivio-demo` volumes can cause authentication failures.

Open the HTTPS demo. It uses a self-signed localhost certificate valid for 14 days. The browser may warn about trust. The smoke script checks the generated certificate directly. Use synthetic data only. This mode has no working external login, email or real checkout credentials.

### Daily start and check

```powershell
node deploy/launch.js demo up
node deploy/monitor.js demo
```

Search **NDLS to MMCT for tomorrow** in India. If dates have rolled past the sample window, run the seed command again and wait for indexing. After code changes, repeat the build before starting.

### Stop

```powershell
node deploy/launch.js demo stop
docker ps --filter label=com.docker.compose.project=trivio-demo
```

The second command should show no running demo containers. See [deployment](DEPLOYMENT.md) for certificate and staging details.

## B. Local development with hot reload

### 1. Install dependencies once

```powershell
$folders = 'admin-service','api-gateway','booking-service','inventory-service','notification-service','payment-service','search-service','user-service','frontend'
foreach ($folder in $folders) {
    npm.cmd ci --prefix $folder
    if ($LASTEXITCODE) { throw "Install failed in $folder" }
    if (!(Test-Path "$folder/.env")) { Copy-Item "$folder/.env.example" "$folder/.env" }
}
```

Reinstall after lockfile changes, with application servers stopped. The ZIP intentionally excludes private credentials. For an existing setup, use the matching local service settings from your trusted development copy. Keep each file private.

### 2. Start the database and messaging services

The existing TRIVIO development machine uses PostgreSQL on **5433**. A fresh installation defaults to **5432**. For 5433, put the following line in a root `.env` file beside `docker-compose.yml`. Preserve other settings. This is separate from the service files.

```dotenv
POSTGRES_HOST_PORT=5433
```

```powershell
docker compose up -d postgres redis zookeeper kafka elasticsearch
docker compose ps
docker compose port postgres 5432
```

Use the reported host port for every database connection. This Compose project reuses development volumes by name. Keep it on a private development machine. Do not reset volumes when troubleshooting.

### 3. Configure services

- In the five database services, set `DATABASE_URL` using the correct database name from step 4. For example, the bundled local defaults on port 5433 use `postgresql://admin:railpass@localhost:5433/admin_service_database`. Existing volumes may have different credentials.
- Match each `REDIS_URL` to the local Redis password. The development default is `redis://:railpass@localhost:6379`. Set Kafka to `localhost:9093`, Elasticsearch to `http://localhost:9200` and `ES_RECREATE_INDICES=false`.
- Generate a different random value for each of `INTERNAL_SERVICE_KEY`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` and `OTP_HMAC_SECRET`. Run `node -p "require('node:crypto').randomBytes(32).toString('hex')"` separately for each new value. Reuse the same internal key across services and match both JWT secrets between the gateway and user service. Keep existing keys for an existing installation.
- Allow `http://localhost:3000` in local origins. Match `GOOGLE_CLIENT_ID` in user-service with `VITE_GOOGLE_CLIENT_ID` in frontend. See [Google setup](frontend/GOOGLE_AUTH_SETUP.md). Keep `VITE_API_BASE_URL=/api`. Never put secrets in the frontend.
- Set notification-service's `SENDGRID_API_KEY`, verified `MAIL_SEND` and `FRONTEND_URL=http://localhost:3000`. Set payment-service's Razorpay Test Mode key ID, secret and separate webhook secret. Set `PAYMENT_RECONCILIATION=true` for provider testing. See [provider checks](RELEASE.md#provider-checks). Localhost cannot receive public callbacks.
- Set `ADMIN_USER_IDS` in the gateway only for trusted user database IDs. No administrator or password is seeded.

### 4. Prepare databases and migrations

Back up populated databases first. The following commands assume the bundled PostgreSQL administrator. They create only missing databases.

```powershell
node scripts/check-env.js frontend --integrations
if ($LASTEXITCODE) { throw 'Correct the listed settings before continuing' }
foreach ($service in 'admin','inventory','booking','payment','user') {
    $db = "${service}_service_database"
    $found = docker compose exec -T postgres psql -U admin -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname='$db'"
    if ($LASTEXITCODE) { throw 'Check PostgreSQL readiness and credentials' }
    if ($found -ne '1') {
        docker compose exec -T postgres createdb -U admin $db
        if ($LASTEXITCODE) { throw "Could not create $db" }
    }
    Push-Location "$service-service"
    try {
        node node_modules/prisma/build/index.js generate
        if ($LASTEXITCODE) { throw "Client generation failed for $service" }
        node node_modules/prisma/build/index.js migrate deploy
        if ($LASTEXITCODE) { throw "Migration failed for $service" }
    } finally { Pop-Location }
}
```

The configuration check compares settings locally. It cannot verify provider accounts. Repeat migration and generation after schema updates. Investigate any drift before continuing.

### 5. Daily start

```powershell
docker compose up -d postgres redis zookeeper kafka elasticsearch
.\scripts\start-local.ps1
```

Wait for startup. Verify the gateway and check logs if any service is delayed.

```powershell
Invoke-RestMethod http://localhost:4000/health
Get-Content logs/search-service.log -Tail 15
Get-Content logs/inventory-service.log -Tail 15
Get-Content logs/notification-service.log -Tail 15
```

Once consumers are ready, seed the first time and refresh when the timetable needs more dates.

```powershell
npm.cmd --prefix admin-service run seed
```

This adds missing schedules over a rolling 14-day window starting tomorrow in India. Existing schedules and cancellations are kept. Indexing is asynchronous. If search stays empty, inspect the consumer logs before retrying. Seeding skips existing rows and cannot repair missing search projections.

Open [TRIVIO](http://localhost:3000) and search NDLS to MMCT for tomorrow. Edit React code under `frontend/src` and service code under the corresponding `src`. Vite reloads UI edits. Restart the app after backend or environment changes. See [verification commands](RELEASE.md#verification) before committing changes.

### Watch live requests

Start the app with `.\scripts\start-local.ps1`. In a **second PowerShell terminal** at the same project root run the following.

```powershell
.\scripts\monitor-local.ps1
```

Try a search in the browser. The monitor prints completed requests, downstream destinations, response codes, timings, database operation names, Kafka publishes and consumer results. Press Ctrl+C to stop watching. The servers keep running.

| Goal | Command |
| --- | --- |
| Watch only new requests | `.\scripts\monitor-local.ps1 -Tail 0` |
| Follow a booking across services | `.\scripts\monitor-local.ps1 -Service gateway,booking,inventory,payment,notification` |
| Only errors | `.\scripts\monitor-local.ps1 -ErrorsOnly` |
| Mark calls taking at least 500 ms | `.\scripts\monitor-local.ps1 -SlowMs 500` |
| Inspect recent output and exit | `.\scripts\monitor-local.ps1 -Once -Tail 20 -NoColor` |
| Follow a single request | `.\scripts\monitor-local.ps1 -RequestId 'paste-the-id-here'` |

To find an ID, open the browser developer tools, go to **Network**, select the API call and copy **X-Request-Id** from the response headers. You can also use the ID at the end of a monitor line. Filters can be combined. The monitor reads the last five entries per active stream by default, or up to 500 when given a request ID, then watches for new entries. A request ID covers the internal calls and Kafka events that carry it. A later payment callback, scheduled job or browser request can start a separate trace.

Green indicates successful HTTP calls, red indicates failed operations, HTTP 4xx/5xx or stderr, yellow indicates warnings or slow operations, blue indicates Kafka and magenta indicates database work. The default slow threshold is 1000 ms. Errors take priority over slow warnings. Colors turn off for redirected output.

The monitor follows managed application logs. Individual `npm run dev` terminals continue to show their own console output. For infrastructure use `docker compose logs --tail 20 -f`. See [log storage and rotation](OPERATIONS.md#local-log-storage) for retention and Docker settings.

### 6. Stop or restart

Finish any active checkouts first. The script ends the local Node processes launched by this version of the startup script. It checks the saved process ID and start time. Keep `logs/*.process.json` while servers are running.

```powershell
.\scripts\stop-local.ps1
docker compose stop
docker compose ps
```

For a backend-only restart, leave Docker running and run the stop and start PowerShell scripts in order. For a complete shutdown, quit Docker Desktop once your other projects are finished. Avoid `docker compose down -v` because it removes stored data.

### Troubleshooting

- If a port is occupied, identify its owner before starting. Stop older manually launched servers from their own terminal. Avoid terminating unrelated Node processes.
- If startup fails, check `logs/<service>.error.log`, `docker compose ps` and `docker compose logs --tail 30 kafka elasticsearch`. Wait for infrastructure readiness before retrying.
- After an interrupted start, run the matching stop script before retrying. Use the same folder and mode for startup and shutdown.
