# Design: KAN-283

Jira: https://agasocial.atlassian.net/browse/KAN-283

> Privacy: no customer data. No secrets. Stripe **test** mode only. **No migrations.**

## UX analysis

Owner/admin adding a card that the bank declines. Must see a clear EN/ES message, not a server error. Lives on existing `/billing` add-card flow — **no new menu item**.

## Open questions — applied

1. **402 vs 422?** → **422** + `CARD_DECLINED` (402 kept for FREE_PLAN_EXPIRED / TRIAL_PAUSED).
2. **subscription.default_payment_method?** → **Yes** when Stripe non-free sub id exists.
3. **Detach if setDefault declines after attach?** → Best-effort detach + 422.
4. **Server locale?** → Stable `code`/`declineCode`; client i18n.
5. **Resume soft-fail after attach?** → Out of scope (not a decline).

## ADR-001 — 422 not 402

See `specs/KAN-283-payment-method-decline/decisions.md`.

## Rollback

Revert the PR. No schema rollback.

## web-design-guidelines

AddPaymentMethodForm: labeled card field (`sr-only` + `htmlFor`), `min-h-11` submit, toast for async errors. No new layout.


## As shipped

- PR [#135](https://github.com/AGASocial/caicos-pool-service/pull/135) → develop (`922b20c`); release [#139](https://github.com/AGASocial/caicos-pool-service/pull/139).
