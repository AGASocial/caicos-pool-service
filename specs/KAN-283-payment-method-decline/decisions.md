# KAN-283 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-283

---

## ADR-001: HTTP 402 for card declines

**Status:** Proposed

### Context

Need a 4xx that is not a generic 400 validation and not 500.

### Options

1. **402** Payment Required — card/payment problem.
2. **422** Unprocessable Entity — semantic validation failure.
3. **400** for all client billing errors.

### Decision

**(1) 402** for Stripe card/decline failures on attach/set-default. Keep 400 for missing `paymentMethodId`. Keep 500 for unexpected.

### Consequences

- Clear monitoring signal (4xx card vs 5xx outage).
- Clients already treat any non-OK as failure.

---

## ADR-002: Preserve decline_code via BillingError — do not stringify-only

**Status:** Proposed

### Context

`handleStripeError` currently returns `new Error(defaultMessage + message)`, erasing Stripe fields.

### Decision

Map Stripe card errors to `BillingError` / `PaymentGatewayError` with `code` + optional `declineCode` (or `cause`). Route reads those fields.

### Consequences

UI and tests get stable codes; human message can still be Stripe’s or mapped.

---

## ADR-003: Customer default is sufficient; also set subscription default

**Status:** Proposed

### Context

Code sets only `customer.invoice_settings.default_payment_method`. Stripe docs: renewal charges use subscription default **then** customer default. Customer-only works; dual-set is safer for trial-created subs with null subscription default.

### Decision

Document sufficiency of customer default; **recommend implementing** `subscriptions.update(..., { default_payment_method })` on attach/set-default when a Stripe subscription exists.

### Consequences

- Trial-end / renewal more predictable.
- Slightly more Stripe API calls on attach.
