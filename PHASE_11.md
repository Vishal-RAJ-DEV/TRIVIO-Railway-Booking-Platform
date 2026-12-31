# Phase 11 — Passenger experience and support

Backend `phase-11` at `f2467ec` starts at `phase-10` commit `6aaf788`. Pair it with `feat/trivio-ui-auth-integration` at `af1b5e7`. The separate UI worktree lives at `tmp/trivio/frontend`. There was no merge into main.

## Passenger walkthrough

- The homepage includes an original railway landscape, travel shortcuts and demo itineraries. The account overview links the next confirmed journey with saved routes, passenger details, the inbox and support.
- Search results can combine a maximum starting fare and minimum seat count with the earlier filters. The URL and saved searches retain both settings. These are train-level filters. They do not guarantee a group can travel in one bay at that price.
- In a regular coach layout, choose two through six people under **Travel together**. The first matching bay uses available berths for the selected segment and berth filter, including side berths. The selection is editable before checkout. Clear the selection to start again. Irregular layouts keep manual selection. Seat holds still begin after review.
- Tickets and receipts group the PNR, passenger or fare entries, refund history and totals. The receipt distinguishes cancelled fares from the original charge. Print mode hides navigation and keeps the development disclaimer visible.
- Search FAQs at `/help`. Sign in and open `/help?tab=support` to send a question or read a reply. Use Refresh to check progress. Replies are in-app only.

## Support workflow

The user service owns HelpRequest records. The authenticated gateway routes GET and POST requests at `/api/users/user/help`. Lists use the signed-in account ID and return ten records per page. Submissions are rate limited and both messages and replies require 10–800 characters. The form warns users to omit credentials, payment details and identification documents.

Support and Administrator staff use the existing `notes.write` permission at `/admin/help`. The dashboard shows the open count. The queue lists open requests oldest first and separates answered requests. The API omits user identifiers. Text entered by passengers remains visible to staff. Sending a reply requires an internal audit reason and atomically closes the request. Concurrent second replies are rejected. A follow-up requires a new request. This is a single-response workflow, without email delivery or attachments.

## Setup and verification

Run `npx prisma migrate deploy` and `npx prisma generate` from user-service. Migration `20261231120000_help_requests` was applied locally. No new environment keys or third-party accounts are needed.

- `node scripts/smoke-local.js` checked seven HTTP services, login, station search, history, seat contention and release. The user-service command `node --test test/local-staff.js` used temporary accounts to verify owner visibility, unauthorized queue denial, staff reply, duplicate rejection and retrieval of the passenger-visible reply.
- 38 backend tests passed. The new `user-service/test/help.test.js` covers input limits, access scope, pagination and saved filter validation.
- The final run of `npm test` in the UI worktree passed 42 tests (3 Node and 39 Vitest). The first staff test run timed out locating a sample account. The staff suite now uses the same five-second async wait as search. The assertion that Support cannot see administrative actions is unchanged.
- `npm run test:browser` built the production app and exercised 15 routes with local API fixtures at 640 and 320 CSS pixels. The checks include 200% CSS zoom at 640 px, automated axe checks at 320 px, keyboard access, modal focus, reload and print-mode visibility of the ticket and receipt. Desktop and mobile homepage previews were reviewed separately in headless Chrome.

## Release boundaries

These automated checks do not cover physical devices, manual screen reader testing or paper output. No live passenger communications or payments were sent. The Phase 10 provider checks remain open. Consider retention and redaction of support messages before using real passenger data. Stop local app processes after testing and keep the UI and backend branches separate until final integration.
