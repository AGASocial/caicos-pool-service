# Design: KAN-280

Jira: https://agasocial.atlassian.net/browse/KAN-280

> Privacy: no customer or staff data. No secrets: env var **names** only.
> **No migrations.**

## UX analysis

### User and moment

Owner/admin opens Billing during a no-card free trial and expects to see when the trial ends, plus the in-app trial banner (KAN-272).

### Job story

When I am on a free trial, I want accurate trial end dates and a visible banner, so I know when to add a card — not a fake renewal charge date.

### Flow

1. Stripe `customer.subscription.*` → normalizer → upsert `current_period_*` from trial_* (trialing) or item/root periods (active).
2. `GET /api/billing/trial-status` reads those columns → banner levels.
3. `/billing` shows **Trial ends \<date\>** and **No payment required** while `trialing`.

### Where it lives

- Existing `/[locale]/billing` card and `TrialBanner` in the layout. No new routes.

### Wireframe (1280 / 375)

Same subscription card; period heading = "Trial ends" / "Fin de la prueba"; next payment = "No payment required". At 375 px text wraps; no horizontal overflow.

### States

| State | UI |
|-------|-----|
| Trialing, dates OK | Trial ends + date; no next charge; banner per KAN-272 |
| Trialing, dates missing | Banner `none` (unchanged guard); period shows `-` |
| Active | Renewal + next payment as today |

### Copy

| Key | en | es |
|-----|----|----|
| `trialEndsLabel` | Trial ends | Fin de la prueba |

## ADR-001 — Map trial_* into current_period_* (no new columns)

See `specs/KAN-280-trial-dates-banner/decisions.md`.

## Rollback

Revert the PR on `develop`/`main`. Optionally resend webhooks after revert only if needed. No schema rollback.

## Resync bad rows

Idempotent upsert on `provider_subscription_id`. After deploy, resend `customer.subscription.updated` from Stripe Dashboard/CLI (Gabriel). Do not run unapproved production writes from agents.

## As shipped

- PR [#130](https://github.com/AGASocial/caicos-pool-service/pull/130) → `develop` (`83e2fef`); [#131](https://github.com/AGASocial/caicos-pool-service/pull/131) → `main` (`89b1833` merge commit).
- Delta vs plan: none material. Screenshots deferred (copy-only UI). E2E known flakes only (`billing-dunning:274`, `billing-stripe:300`).
- Signup path is `/[locale]/auth/register` (not `/signup`).
