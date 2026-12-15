# Spec Delta: billing-trial-dates

## Purpose

Correct trial and billing period dates from Stripe subscription payloads across API shapes, surface accurate trial UI on Billing, and send new company signups to locale onboarding.

## ADDED Requirements

### Requirement: Period bounds from item or root

The system SHALL extract subscription period start/end preferring `items.data[0].current_period_*`, then the subscription root fields, and SHALL fall back to `billing_cycle_anchor` + plan interval only when end is still missing.

#### Scenario: New API shape (periods on item)
- **WHEN** a subscription payload has `current_period_*` only on `items.data[0]`
- **THEN** normalized/adapter period bounds equal those item timestamps

#### Scenario: Legacy API shape (periods on root)
- **WHEN** a subscription payload has `current_period_*` on the subscription root
- **THEN** normalized/adapter period bounds equal those root timestamps

### Requirement: Trial window while trialing or paused

While Stripe status is `trialing` or `paused` and `trial_start`/`trial_end` are present, the system SHALL store those as `current_period_start`/`current_period_end` (and SHALL NOT use the post-trial item billing period as the trial end).

#### Scenario: Trialing with item billing period after trial_end
- **WHEN** status is `trialing`, `trial_end` is set, and `items.data[0].current_period_end` is later than `trial_end`
- **THEN** stored `currentPeriodEnd` equals `trial_end`

### Requirement: Billing page trial copy

On `/[locale]/billing`, when subscription status is `trialing`, the period label SHALL be the bilingual trial-ends label (not renewal), and next payment SHALL be no payment required (not an amount on a date).

#### Scenario: Trialing subscription on billing page
- **WHEN** the owner views Billing with status `trialing` and a period end date
- **THEN** they see Trial ends / Fin de la prueba with that date and no next-payment amount

### Requirement: Company signup lands on onboarding

Company (non-invite) email confirmation SHALL set auth callback `next` to `/{locale}/onboarding` so PKCE confirms reach the plan picker.

#### Scenario: New company registers in Spanish
- **WHEN** `POST /api/auth/register` succeeds with `companyName` and `locale=es`
- **THEN** `emailRedirectTo` contains `next=%2Fes%2Fonboarding`
