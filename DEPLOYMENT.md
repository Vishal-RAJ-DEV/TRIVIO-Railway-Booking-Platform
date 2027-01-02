# TRIVIO container deployment

The application stack contains seven backend services, the API gateway, the web server and a one-time topic and search readiness job. The web server serves the Vite build on HTTPS and proxies /api/ without rewriting the request body. The API gateway trusts one proxy only in this stack. Nginx replaces incoming forwarding headers. Keep the gateway private and avoid adding another proxy without reviewing client address handling and rate limits.

Use Node 22.21.0 or compatible, Docker with Linux containers, Compose with support for start_interval and up --wait, and OpenSSL. Run commands at the integrated project root. The scripts use built-in Node modules. The images install their own dependencies. No host npm install is required for the deployment commands.

## Isolated local demo

This uses a separate trivio-demo project with PostgreSQL 15, Redis, single-node Kafka and Elasticsearch. It does not use the developer .env files or the existing railway-booking-platform volumes. It does use the same host resources, so allow space for nine application images and start with the other stack stopped. The demo has synthetic provider keys. Use no real passenger data. Live checkout, Google login and email delivery are outside this demo.

```powershell
node deploy/demo.js
node deploy/launch.js demo check
node deploy/launch.js demo build
node deploy/launch.js demo up
node deploy/smoke.js
node deploy/launch.js demo seed
node deploy/smoke.js --seeded
```

Stop at the first failing command. The generator refuses to overwrite tmp/deploy-demo. Reuse that directory when restarting against existing volumes. The demo certificate lasts 14 days and is self-signed. The smoke test trusts this certificate only for its local requests. No machine trust settings are changed. A browser may show an untrusted-certificate warning at [the demo site](https://localhost:8443). Use a trusted certificate for shared environments.

Seeding is explicit. The seed command switches only its own process to development mode, verifies the demo database name, username, host and Kafka address, and checks search and inventory first. Run it again to extend upcoming dates. Kafka processing is asynchronous. If seeded search is initially empty, check consumer logs and retry the seeded check when indexing is complete. The seeded check expects train 12952 from NDLS to MMCT tomorrow, an overnight journey, a positive fare and 72 seats.

```powershell
docker compose --env-file tmp/deploy-demo/.env -f compose.deploy.yml -f compose.demo.yml ps -a
docker compose --env-file tmp/deploy-demo/.env -f compose.deploy.yml -f compose.demo.yml logs --tail 40 prepare
node deploy/launch.js demo stop
```

Stopping keeps the database and broker volumes. Do not change the generated credentials while reusing those volumes. For certificate renewal, replace only the certificate and its matching key under tmp/deploy-demo/tls, validate again and restart the web container. Keep private files outside version control.

## Staging with private infrastructure

1. Prepare a private single-host Docker environment with a dedicated broker, Redis, Elasticsearch and five PostgreSQL databases with separate roles. Use the [release guide](RELEASE.md) for service requirements. Do not use the local demo infrastructure or development credentials. The current Kafka client expects one reachable broker address and uses a private plaintext network. Providers requiring SASL/TLS need additional client configuration. Search expects unauthenticated access from the private network. Keep all datastore endpoints unreachable from the public internet.
2. Provision a valid certificate chain and matching private key as fullchain.pem and privkey.pem under the configured TLS directory. The web container runs as UID 101. Limit access on the host and grant that container read access. The directory is mounted read-only.
3. Use the keys in [deploy/staging.example](deploy/staging.example) to provision tmp/staging/.env using the host secret manager. Restrict the directory and file permissions. Do not log the rendered Compose configuration. Docker operators can read container environment values. Choose a unique IMAGE_TAG for the release and set PUBLIC_ORIGIN to the exact external HTTPS origin, including any nonstandard port. Change WEB_BIND and HTTPS_PORT only when the target listener has been approved. Only the web service publishes a port.
4. Use four independently generated secrets of at least 32 characters for access, refresh, OTP and internal authentication. Use a verified sender, restricted SendGrid key, Google web client ID and its registered origin. The client ID is public and compiled into the web image. Rebuild after changing it. Set separate Razorpay Test Mode credentials and webhook secret and enable reconciliation. Do not use live keys.
5. Back up each database and record the previous image tag before starting. Each database service runs its committed Prisma migrations before starting the HTTP listener. Deploy one instance per service. Migrations are independent across databases. Stop and review a partial migration before proceeding. A failed migration exits the process, and the restart policy can retry it.

```powershell
node deploy/launch.js staging check
node deploy/launch.js staging build
node deploy/launch.js staging up
```

Startup waits for infrastructure checks, application health and the web listener. The broker role must be able to list topics and create missing ones. Existing topics and indices are preserved. The notification worker opens a loopback health listener after Kafka subscription. Health probes check process responsiveness and initial startup. They do not guarantee continued downstream connectivity. Compose restart policies handle process exits. An unhealthy running container still needs operator attention.

Verify the trusted HTTPS endpoint, access controls, train search, browser login, mail and the [Test Mode payment checklist](RELEASE.md#provider-checks). The webhook path is /api/payments/webhooks/razorpay. Register the full HTTPS URL separately after approval. No script registers external webhooks, publishes images or deploys to a remote host.

For a controlled stop use `node deploy/launch.js staging stop`. Keep the previous images. Restore the previous image tag and configuration only after checking database compatibility. Follow [rollback instructions](RELEASE.md) for in-progress payments or incompatible migrations.

## Monitoring

Run `node deploy/monitor.js demo` or `node deploy/monitor.js staging` after startup. See the [monitoring runbook](OPERATIONS.md) for scheduling, exit codes, log retention and recovery.

## Automation

The release workflow runs deployment validation before packaging. The manual Isolated container smoke test workflow builds and starts a temporary local stack on its runner and checks HTTPS and seeded search. Neither workflow has deployment credentials or publishes a live environment.
