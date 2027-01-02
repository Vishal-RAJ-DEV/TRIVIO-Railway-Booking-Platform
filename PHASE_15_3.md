# Phase 15.3 — Local deployment verification

Branch `phase-15.3` builds on Phase 15.2 commit `49c33ef`. The integrated frontend source is unchanged. See the [deployment guide](DEPLOYMENT.md) for commands and [release procedure](RELEASE.md) for rollback.

## Results

- Built nine application images locally, including the Vite frontend served by Nginx. The preparation job exited successfully. All 13 long-running containers were healthy after restart.
- Verified 21 completed migrations across five isolated PostgreSQL databases with separate service roles. Admin applied four, booking seven, inventory three, payment one and user six.
- Seeded seven trains over 14 days. All 98 schedules survived restart. The HTTPS search returned train 12952 from NDLS to MMCT for January 3, 2027 with a positive fare, next-day arrival and 72 seats in inventory.
- Checked TLS with the generated local certificate, static assets, deep links, unauthenticated profile access and origin handling. The gateway accepted a signed synthetic webhook probe and rejected altered and unsigned requests.
- All 51 automated tests passed locally. After adding a packaging check for required deployment files, all five release and deployment tests passed again. The release now explicitly includes the demo database initialization script.
- Stopped both local stacks and retained their volumes. The demo uses a separate generated configuration under `tmp/deploy-demo` excluded from Git and the source archive.

## Remaining verification

The Docker test used synthetic provider settings and a local self-signed certificate. No remote deployment, public tunnel, browser checkout, real email delivery or external login was run in this phase. GitHub Actions execution remains unverified. Kafka requires a private network with the current configuration.

Before opening staging, provision the approved host, trusted TLS and private dependencies described in the deployment guide. Complete the [Razorpay Test Mode checks](PHASE_15_2.md) including public delivery and provider-side failure handling. Monitoring and final release approval remain separate work. No changes were merged into main or pushed.
