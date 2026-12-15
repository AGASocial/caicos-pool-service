# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-283 · Epic KAN-28 · Related: KAN-272, KAN-148

Approved by Gabriel on 14 Dec 2026 (`specs/KAN-283-payment-method-decline/`).

## Why

Card declines on `POST /api/billing/payment-methods` were returned as HTTP 500 because Stripe card errors were stringified into generic `Error`s. That looked like an outage and broke friendly client messaging.

## What Changes

- Preserve Stripe card/`decline_code` via `PaymentGatewayError` (`CARD_DECLINED`).
- Route returns **422** + `{ error, code, declineCode? }` (not 402 — reserved for access gates).
- en/es i18n map in `AddPaymentMethodForm`.
- Also set `subscription.default_payment_method` when a Stripe paid/trialing/paused sub exists.
- Best-effort detach if attach succeeds but set-default declines.
- Unit tests with mocked declines / `pm_card_*` names only (no raw PANs).

### Non-goals

- Migrations; live Stripe; Elements layout redesign; resume soft-fail after attach (tracked separately).

### Cost / migration

- **Migration:** none. **Monthly cost:** $0.

## Capabilities

### New Capabilities

- _(none)_

### Modified Capabilities

- `billing-payment-methods`: card declines → 422; subscription default PM on attach.

## Impact

- Admin portal payment-methods API, Stripe adapter, AddPaymentMethodForm toasts.
