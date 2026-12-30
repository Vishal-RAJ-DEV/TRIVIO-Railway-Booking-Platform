# Phase 6 · Accessibility and mobile usability

The project review ends with Phase 5 staff operations. This phase takes the next open item from the frontend roadmap, listed there as Phase 7. Backend branch `phase-6` starts at `cb4b31b` and records the verification results. The application changes are on `feat/trivio-ui-auth-integration` at `238c485`. No backend runtime, schema or environment changes are needed.

## Changes

- Shared inputs and selects associate labels and errors with unique IDs, retain hint descriptions and expose validation state. Buttons remain disabled during submission.
- A skip link, visible focus outlines, mobile menu Escape handling and focus on route changes support keyboard navigation. Autocomplete keeps the highlighted station visible.
- The cancellation dialog uses native modal focus containment, starts on the safe action and restores focus on dismissal. Request errors appear inside the dialog. Escape and backdrop dismissal are blocked during submission.
- The booking timer remains readable without announcing every tick. It announces the final minute and expiry separately. Status changes, busy states, selected filters and pagination have accessible feedback.
- Narrow booking layouts wrap long references and actions. Header, footer and label contrast improved. Reduced motion preferences disable motion effects.

## Verification

From the paired UI checkout's frontend folder run `npm ci`, `npm test` and `npm run test:browser`. The browser script uses installed Chrome by default. It builds the app, serves it on loopback, intercepts API requests with synthetic data and closes the preview after testing.

| Check | Observed result |
| --- | --- |
| Node and Vitest | 3 Node and 23 Vitest tests passed |
| Production build | Passed |
| Chrome keyboard | Skip link, menu dismissal, route focus, cancellation dialog Tab, Shift+Tab, Escape, focus restoration and reload passed |
| Layout | No horizontal page overflow on the seven sampled screens at 320 and 640 CSS pixels, including 200% CSS zoom at 640 |
| axe-core | No violations reported under the selected WCAG 2.0 and 2.1 A/AA tags at 320 pixels |
| Local gateway | All seven HTTP health checks, search, authentication, profile, passenger access denial, booking history, journey validation, overlapping holds and release passed |
| Live guest search | Selected NDLS and MMCT suggestions with Arrow Down and Enter for 31 December 2026. Results and reload fit a 320-pixel viewport. |

The browser suite covers home, search, profile, password recovery, empty booking history, Support overview and confirmed booking detail. Fixtures include a synthetic passenger and booking, delayed API responses and blocked external requests. The separate live checks used the local Docker dependencies and `node scripts/smoke-local.js`. The smoke test removed its temporary account. Application processes were stopped afterward. Existing Docker dependencies were left running.

## Release checks

Manual screen reader testing, native browser zoom and real-device checks remain open. Automated checks sample specific states and cannot establish full WCAG conformance. CSS zoom is a layout test. The public Razorpay webhook, provider failure simulation and provider refund retry remain deferred. No external payment or notification was needed for this phase.
