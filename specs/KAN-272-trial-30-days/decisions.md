# KAN-272 — Decision log

ADR-style entries. All ADRs were accepted when Gabriel approved `spec.md` (Dec 8, 2026).

---

## ADR-001: No card up front; Stripe trial with pause at the end

**Status:** Accepted

### Context
Gabriel (8 Dec 2026) decided no card up front, overriding the earlier card-required version. Stripe supports trials without a payment method with `payment_method_collection=if_required` and `trial_settings.end_behavior.missing_payment_method` = `pause` | `cancel` | `create_invoice`.

### Options
1. Pause at trial end.
2. Cancel at trial end.
3. Create an invoice (→ `past_due`).

### Decision
Option 1 (baseline from Cadenza, consistent with Gabriel).

### Consequences
- Positive: same subscription resumes when a card is added; no data deleted; no invoice, so no dunning.
- Negative: needs `paused` support in DB and code; resume is not automatic in Stripe (ADR-003).

---

## ADR-002: Store Stripe `paused` as `paused` (small migration)

**Status:** Accepted

### Context
Normalizer maps `paused` → `active`; DB CHECK lacks `paused`.

### Options
1. Add `paused` to the CHECK and map it 1:1.
2. Reuse `unpaid`/`canceled` for paused.

### Decision
Option 1 (proposed).

### Consequences
- Positive: explicit state for banner, access and resume.
- Negative: one constraint migration with rollback.

---

## ADR-003: Read-only while paused; resume from our code when a card is added

**Status:** Accepted

### Context
Stripe does not resume a paused subscription automatically when a payment method is attached; the portal offers "Start subscription".

### Options
1. Paused = read-only (KAN-147 guard). Resume on card attach (app form or `payment_method.attached`) via `subscriptions.resume`.
2. Paused = full access.
3. Paused = locked out.

### Decision
Option 1 (proposed).

### Consequences
- Positive: meets "adding a card reactivates it"; data visible.
- Negative: small hook in payment-method flows.

---

## ADR-004: Trial length in plan data (`features.trial_days`)

**Status:** Accepted

### Options
1. `features.trial_days = 30` on Standard and Pro.
2. Code constant `PAID_TRIAL_DAYS`.

### Decision
Option 1 (proposed), changeable without deploy.

---

## ADR-005: One trial per company

**Status:** Accepted

### Decision
Eligible only if the company's billing owner never had a paid Stripe subscription (any status). No new column.

---

## ADR-006: Trial emails behind `BILLING_TRIAL_EMAILS_ENABLED`, default off

**Status:** Accepted

### Context
Standing rule: no customer email without Gabriel's approval. The existing `trial_will_end` email has no flag. Stripe fires `trial_will_end` 3 days before the end (≈ day 27), not on days 23 and 28.

### Decision
Daily job for days 23 and 28 and the `trial_will_end` handler all check the flag. Flag stays off until Gabriel approves.

---

## ADR-007: Banner in the existing layout slot

**Status:** Accepted

### Decision
`TrialBanner` next to `FreePlanExpiredBanner` in `LayoutWrapper`, owner/admin only, 3 levels + paused, en/es. No new menu items.
