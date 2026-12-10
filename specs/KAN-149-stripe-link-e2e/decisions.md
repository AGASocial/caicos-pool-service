# KAN-149 — Decision log

ADR-style entries. Newest last. ADR-001..004 are **Proposed** (engineering) until Gabriel approves `spec.md`; ADR-005..009 are **PO decisions** (Cadenza, 2026-12-10) that refine or settle them.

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

**Status:** Proposed — confirmed by PO, see ADR-006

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

**Status:** Proposed — refined by PO, see ADR-005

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

**Status:** Proposed — confirmed by PO, see ADR-009

### Context
Current repo video rule: MP4 only for **large** features, recorded with `PLAYWRIGHT_VIDEO=on` on the Mac, saved under `/Volumes/extension`, uploaded via `gh`. Small PRs: screenshots + CI comment.

### Decision
Treat KAN-149 as a small QA PR → screenshots only unless Gabriel reclassifies it.

---

## ADR-005: Link E2E is local-first; CI only as non-blocking `workflow_dispatch` after 3 green Mac runs

**Status:** Accepted — PO (Cadenza), 2026-12-10 (refines ADR-003)

### Context
Hosted Checkout resists automation and Link adds OTP / bot checks. A flaky Link job must not block merges.

### Options
1. Add to the blocking `e2e-qa.yml` run.
2. Local only by default; optional non-blocking `workflow_dispatch` later.

### Decision
Option 2. Local on the Mac against Development by default. It enters `e2e-qa.yml` only as a non-blocking `workflow_dispatch`, after 3 green runs on the Mac. Never a required check.

### Consequences
- Positive: `develop` merges are never gated by Link flakes.
- Negative: Link regressions are caught only on local/manual/dispatch runs.

---

## ADR-006: Pay-now only (`trial: false`)

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-002)

### Decision
Pay-now only. Link needs a payment method; the no-card trial path is out of scope.

### Consequences
- Positive: real Link payment path; subscription ends `active`.
- Negative: creates a paid test subscription that cleanup must cancel (see ADR-009).

---

## ADR-007: Link variant = whichever the spike shows is stable; default enrol once per run

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
Two variants: enrol Link once per run (test data + OTP `000000`) or reuse a returning test identity.

### Decision
Use whichever variant the spike shows is stable. Default: enrol once per run with test data and OTP `000000`. Document which variant was kept in `docs/QA.md` and in As built.

### Consequences
- Positive: no dependence on a long-lived shared Link identity by default.
- Negative: each run does the enrol step (slightly longer).

---

## ADR-008: Test card typed only into Stripe’s fields; never logged

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Decision
If enrolment needs a card, use Stripe **test** card data typed only into Stripe-hosted fields. It is never logged (console, annotations, filenames, artifacts).

### Consequences
- Positive: matches the existing `billing-stripe` practice; no PAN leakage surface.
- Negative: none beyond the usual review check (AC-10).

---

## ADR-009: Screenshots only; cleanup cancels the paid test subscription

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-004)

### Decision
- Screenshots only, no video.
- Extra acceptance criterion (AC-8): cleanup cancels the paid test subscription the test creates.

### Consequences
- Positive: no orphaned active test subscriptions in Stripe test mode.
- Negative: cleanup must run on failure too (`afterAll`).
