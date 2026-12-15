# billing-payment-methods Specification

## Purpose

TBD - created by archiving change kan-283-payment-method-decline. Update Purpose after archive.

## Requirements

### Requirement: Card declines return 422 with stable code

When attaching or setting a default payment method, Stripe card / decline errors SHALL return HTTP 422 with `code: CARD_DECLINED` and optional `declineCode`, not HTTP 500. HTTP 402 remains reserved for account access gates.

#### Scenario: Attach decline is 422

- **WHEN** Stripe attach fails with a card error (e.g. test PM `pm_card_visa_chargeDeclined`)
- **THEN** the API responds 422 with `code` CARD_DECLINED

#### Scenario: Distinct decline codes

- **WHEN** the Stripe error includes `decline_code` such as `insufficient_funds`, `expired_card`, or `incorrect_cvc`
- **THEN** the response includes that `declineCode` for client i18n

#### Scenario: Unexpected errors stay 500

- **WHEN** a non-card unexpected error occurs after a successful classification path
- **THEN** the API responds 500

### Requirement: Subscription default payment method on attach

When setting the customer default payment method and a non-free Stripe subscription exists, the system SHALL also set `subscription.default_payment_method`.

#### Scenario: Dual default on attach

- **WHEN** a QA tenant with a trialing Stripe subscription adds a card as default
- **THEN** both customer invoice default and subscription default are updated
