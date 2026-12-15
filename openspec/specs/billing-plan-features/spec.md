# billing-plan-features Specification

## Purpose

TBD - created by archiving change kan-282-trialing-plan-features. Update Purpose after archive.

## Requirements

### Requirement: Paid-effective plan features for Live Status Board

The system SHALL resolve `planId` for `GET /api/billing/plan-features` using paid-effective subscription statuses (`active`, `trialing`, `past_due`) and SHALL NOT treat `paused` as entitled to paid plan features.

#### Scenario: Trialling Standard gets the board

- **WHEN** the company subscription is `trialing` on `plan_necessary_month` with a non-expired period
- **THEN** the response `planId` is Standard and `features.live_status_board` is true

#### Scenario: Trialling Pro gets the board

- **WHEN** the company subscription is `trialing` on `plan_pro_month` with a non-expired period
- **THEN** the response `planId` is Pro and `features.live_status_board` is true

#### Scenario: Free stays gated

- **WHEN** the subscription is Free `active`
- **THEN** `features.live_status_board` is false (unless an explicit feature flag overrides)

#### Scenario: Paused paid is not entitled

- **WHEN** the subscription is a paid plan with status `paused`
- **THEN** effective `planId` is Free and the board is not entitled

#### Scenario: past_due keeps paid features during grace

- **WHEN** the subscription is a paid plan with status `past_due` and a non-expired period
- **THEN** the response keeps the paid `planId` and `live_status_board` is true

### Requirement: Default payment method detach during trial

The system SHALL block deleting the default payment method when a paid-effective subscription (`active` | `trialing` | `past_due`) exists for the user.

#### Scenario: Cannot remove default PM while trialing

- **WHEN** the user has a default payment method and a `trialing` Standard subscription
- **THEN** `detachPaymentMethod` fails with `CANNOT_REMOVE_DEFAULT`
