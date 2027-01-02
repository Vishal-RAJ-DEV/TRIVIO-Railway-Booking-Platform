# Phase 15.1 - Integrated release candidate

## Source

The local release/v1.0 branch combines Phase 14 (a839cf9) and feat/trivio-ui-auth-integration (f65a242) at merge commit f4beb9b. The merge produced tree d3122a16a419420ce14f0f391c5914cab22d82c6, identical to the Phase 14 archive manifest. No conflict resolution was needed. The release does not modify either input branch or main.

Commit f4899a0 updates packaging, CI and test entry points. The application frontend and service runtime sources are unchanged. The checkout test now uses frontend/ automatically. The local coach test also resolves frontend/ from its own location and picks a date inside the rolling seed window.

## Verification

- Backend and release checks passed 48 tests. The new packaging test uses a repository with only one commit. It verifies the manifest, rejects an overwrite and leaves HEAD unchanged.
- The frontend installed from its lockfile. All 3 Node and 40 Vitest tests passed. The Vite production build passed.
- The Chrome fixture suite checked 16 routes at 320 and 640 CSS pixels, including keyboard navigation, modal focus, reload and automated accessibility checks.
- The local smoke run reached seven HTTP services through the Vite proxy and gateway. It checked login, booking history, access restrictions, search and segment boundaries. Twelve overlapping requests produced one hold and eleven conflicts. The seat became available after release.
- A 320-pixel Chrome run verified class selection across login and reload, combined seat pricing, passenger entry, saved trips, running updates and inbox access.
- The first checkout navigation exceeded 30 seconds during startup. The unchanged browser suite passed on rerun. Chrome verified checkout after reload, ticket, cancellation, completed refund and seat release. Edge verified the declined order and seat release. Signed callback replay and simulated email assertions passed. Local services and seeded inventory were real. Razorpay and SendGrid delivery were simulated.
- The staff suite initially hit HTTP 429 after the smoke and coach runs shared its limit window. A second run timed out during login. With a separate Redis namespace and a gateway readiness probe, the full suite passed in 117 seconds with the same rate limits and assertions. It covered passenger denial, all four staff roles, protected accounts, suspension and audit records. These startup delays warrant monitoring on staging.

## Reproduction and limits

Use the [release guide](RELEASE.md) from a checkout of release/v1.0. Run each suite independently to avoid sharing a gateway rate-limit window. The test machine used Node 22.21.0 and a fresh frontend install. Temporary directory junctions reused the local backend dependencies and generated clients. Phase 14 separately tested fresh dependency installation and migration replay. This phase used automated browser checks. A person should review the interface on target devices before launch.

The original Compose port override, inventory comments, user lockfile metadata and profile-controller edit remain in the original working directory, outside this release. The two untracked planning documents were left alone. No private configuration was packaged.

The next step is Phase 15.2 in Razorpay Test Mode. Verify provider-originated declines and signed callback delivery at an approved public HTTPS endpoint. Keep live payments disabled. See the [final project report](FINAL_REPORT.md) for the remaining operational and launch requirements. No push, hosted CI run, public deployment, release tag or merge into main was performed.
