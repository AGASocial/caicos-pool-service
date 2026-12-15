# KAN-283 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-283

---

## ADR-001: HTTP 422 for card declines (not 402)

**Status:** Accepted (Gabriel 14 Dec 2026)

### Context

Need a 4xx that is not a generic 400 validation and not 500. Stripe’s API often uses 402 for card errors, but Cadenza already uses **402** for company access: `FREE_PLAN_EXPIRED` and `TRIAL_PAUSED` (`admin-portal/src/lib/company-access.ts`). Middleware / write guards interpret 402 as read-only access.

### Options

1. **402** Payment Required — matches Stripe; collides with access semantics.
2. **422** Unprocessable Entity — card/instrument rejected; stable `code: CARD_DECLINED`.
3. **400** for all client billing errors.

### Decision

**(2) 422** for Stripe card/decline failures on attach/set-default. Keep 400 for missing `paymentMethodId`. Keep 500 for unexpected. Keep 402 exclusively for access/read-only.

### Consequences

- Clear monitoring signal (4xx card vs 5xx outage vs 402 access).
- Clients already treat any non-OK as failure; map by `code`, not status alone.

---

## ADR-002: Preserve decline_code via BillingError — do not stringify-only

**Status:** Accepted (Gabriel 14 Dec 2026)

### Context

`handleStripeError` currently returns `new Error(defaultMessage + message)`, erasing Stripe fields.

### Decision

Map Stripe card errors (`StripeCardError` / `type === 'card_error'`) to `BillingError` / `PaymentGatewayError` with `code` + optional `declineCode` (or `cause`). Route reads those fields.

### Consequences

UI and tests get stable codes; human message can still be Stripe’s or mapped.

---

## ADR-003: Customer default is sufficient; also set subscription default

**Status:** Accepted (Gabriel 14 Dec 2026)

### Context

Code sets only `customer.invoice_settings.default_payment_method`. Stripe docs: renewal charges use subscription default **then** customer default. Customer-only works; dual-set is safer for trial-created subs with null subscription default. Dunning E2E already sets both.

### Decision

Document sufficiency of customer default; **recommend implementing** `subscriptions.update(..., { default_payment_method })` on attach/set-default when a Stripe subscription exists.

### Consequences

- Trial-end / renewal more predictable.
- Slightly more Stripe API calls on attach.
