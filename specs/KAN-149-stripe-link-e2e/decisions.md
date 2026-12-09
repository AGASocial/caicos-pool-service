# KAN-149 — Decision log

ADR-style entries. Newest last. All **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Dedicated Link E2E; keep card E2E Link-opt-out

**Status:** Proposed

### Context
`billing-stripe.spec.ts` unchecks Link to keep card checkout stable. Mixing Link into that helper would reintroduce flakiness into the required CI card path.

### Options
1. New dedicated spec file for Link.
2. Parameterize `payOnStripeCheckout({ link: true })` in the existing file.

### Decision
Option 1 (proposed).

### Consequences
- Positive: card CI stays green; Link failures are isolated.
- Negative: some duplicated Checkout navigation setup.

---

## ADR-002: Pay-now (`trial: false`), not trial checkout

**Status:** Proposed

### Context
KAN-272 trials use `payment_method_collection=if_required` with no card. Link is a saved-payment / wallet path and needs a payment method.

### Options
1. Pay-now Link checkout.
2. Attempt Link during no-card trial.

### Decision
Option 1 (proposed).

### Consequences
- Positive: real Link payment path; subscription ends `active`.
- Negative: creates a paid test subscription that must be canceled/cleaned in Stripe test mode.

---

## ADR-003: Local-first; CI only after stability proof

**Status:** Proposed

### Context
Stripe documents that hosted Checkout resists heavy automation; Link adds OTP / bot checks. Test OTP is `000000`.

### Options
1. Require green in `e2e-qa.yml` from day one.
2. Local Development first; CI optional after Gabriel OK.

### Decision
Option 2 (proposed).

### Consequences
- Positive: avoids blocking `develop` merges on Link flakes.
- Negative: Link regressions might only show on local/manual runs until CI is enabled.

---

## ADR-004: Screenshots only (no MP4) for this PR

**Status:** Proposed

### Context
Current repo video rule: MP4 only for **large** features, recorded with `PLAYWRIGHT_VIDEO=on` on the Mac, saved under `/Volumes/extension`, uploaded via `gh`. Small PRs: screenshots + CI comment.

### Decision
Treat KAN-149 as a small QA PR → screenshots only unless Gabriel reclassifies it.
