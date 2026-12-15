# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-282 · Epic KAN-28 · Related: KAN-64, KAN-272, KAN-147, KAN-148

Approved by Gabriel on 14 Dec 2026 (`specs/KAN-282-trialing-plan-features/`).

## Why

`GET /api/billing/plan-features` only applied `planId` when `status === 'active'`, so Standard/Pro **trialing** tenants saw Free features and the Live Status Board upgrade wall.

## What Changes

- Resolve `planId` via shared `getEffectivePlanId` / `isPaidSubscriptionEffective` (`active` | `trialing` | `past_due`).
- Export `getLiveStatusBoardAccess` beside that helper; keep board UI unchanged.
- Fix same-class `detachPaymentMethod` default-PM guard to paid-effective statuses.
- Unit + component tests for status matrix and upgrade-card absence when board entitled.

### Non-goals

- Migrations; Stripe changes; redesign of upgrade copy; new menu items.

### Cost / migration

- **Migration:** none. **Monthly cost:** $0.

## Capabilities

### New Capabilities

- _(none)_

### Modified Capabilities

- `billing-plan-features`: paid-effective planId for feature gates; detach default PM guard during trial/grace.

## Impact

- Admin portal plan-features API and Live Status Board entitlement; payment-method detach guard.
