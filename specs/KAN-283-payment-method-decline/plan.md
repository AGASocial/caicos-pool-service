# KAN-283 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-283 |
| **Status** | Draft |

## Approach

1. **Typed Stripe mapping** in `StripeAdapter.handleStripeError` (or sibling): if `StripeCardError` / `code` in card set / `decline_code` present → throw `BillingError` or `PaymentGatewayError` with `code: 'CARD_DECLINED'` and metadata `declineCode`.
2. **Route** `POST` (and optionally PATCH default) in `payment-methods/route.ts`: if BillingError card class → `errorResponse(message, 422, { code, declineCode })`; else 500. Do **not** use 402 (reserved for `FREE_PLAN_EXPIRED` / `TRIAL_PAUSED`).
3. Extend `errorResponse` in `billing/server.ts` if it currently only accepts message+status — allow optional fields without leaking stack traces.
4. **UI:** map `code`/`declineCode` → next-intl keys in `AddPaymentMethodForm`.
5. **Tests:** mock Stripe errors; table-driven decline_codes. Optional e2e with attach-fail tokens (`pm_card_visa_chargeDeclined*`, `pm_card_chargeDeclinedExpiredCard`, …) against Stripe **test** mode only.
6. **Hardening (recommended same PR):** after successful customer default, if user has provider subscription id, `stripe.subscriptions.update(subId, { default_payment_method: pmId })`.

## Migration

**None.**

## Components

| Area | Change |
|------|--------|
| DB | None |
| API | payment-methods route; stripe adapter error mapping; optional subscription default update |
| Admin UI | AddPaymentMethodForm toast mapping; en/es strings |
| Mobile | None |
| Email | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Losing decline_code in Error wrap | Typed BillingError / cause field |
| Confusing 402 with access gates | Use 422 + `CARD_DECLINED`; leave 402 for company-access |
| Setting subscription default on wrong sub | Only update non-free Stripe provider_subscription_id from DB |

## Test plan

- Unit: attach decline → 422 + code; unexpected → 500.
- Unit: decline_code mapping table.
- Component: toast key selection.
- Manual/QA: Stripe test PM tokens only.

## Stripe test PaymentMethods (reference)

Use Stripe docs list for test PMs, e.g.:

- `pm_card_visa_chargeDeclined` (attach fails — this ticket)
- `pm_card_visa_chargeDeclinedInsufficientFunds`
- `pm_card_chargeDeclinedExpiredCard`
- `pm_card_chargeDeclinedIncorrectCvc`
- Contrast (out of scope): `pm_card_chargeCustomerFail` / `pm_card_visa` — attach OK

Never `4242…` raw PAN in automated attach-via-API tests when a `pm_card_*` exists.

## Rollout

- Normal deploy; no flag; no DB.
- Do not run against live Stripe or production keys from this work.
