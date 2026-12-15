# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-280 · Epic KAN-28 · Related: KAN-272 (trial), KAN-278 (signup callback)

Approved by Gabriel on 14 Dec 2026 (`specs/KAN-280-trial-dates-banner/`).

## Why

Trialing subscriptions store wrong period dates and skip the trial banner because period fields are read only from the Stripe subscription root. Newer webhook payloads put `current_period_*` on `items.data[0]`, and while trialing the correct window is `trial_start` / `trial_end`. The billing page also shows renewal / next payment during the trial.

## What Changes

- Shared Stripe period extraction (item → root; prefer `trial_*` when `trialing`/`paused`).
- Adapter + webhook normalizer use it when writing `current_period_*`.
- Billing page: "Trial ends" + no next payment during trial (en/es).
- Company signup email confirm `next` → `/{locale}/onboarding`.
- Unit tests for old/new API shapes; document idempotent webhook resync for bad rows.

### Non-goals

- Migrations; Stripe API version change; live Stripe writes / charges; Jira updates from this session; modifying the live QA trialing subscription.

### Cost / migration

- **Migration:** none. **Monthly cost:** $0.

## Capabilities

### New Capabilities

- _(none)_

### Modified Capabilities

- `billing-trial-dates`: correct trial/period dates from Stripe shapes; billing UI trial copy; signup onboarding redirect.

## Impact

- Admin portal billing webhook path, trial banner data, `/billing` labels, register confirm redirect.
- Existing rows with wrong dates need a Stripe event resend after deploy (Gabriel).
