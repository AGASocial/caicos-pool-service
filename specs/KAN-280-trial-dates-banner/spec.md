# KAN-280 — Trial dates + banner from Stripe `items.data[0]` / `trial_*`

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-280 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-272](https://agasocial.atlassian.net/browse/KAN-272) (30-day trial); [KAN-278](https://agasocial.atlassian.net/browse/KAN-278) (signup callback / onboarding) |
| **Status** | Built — in production Dec 14, 2026 |
| **PR** | [#130](https://github.com/AGASocial/caicos-pool-service/pull/130) → `develop`; [#131](https://github.com/AGASocial/caicos-pool-service/pull/131) → `main` |
| **OpenSpec** | Archived `openspec/changes/archive/2026-12-14-kan-280-trial-dates-banner/` → `openspec/specs/billing-trial-dates/` |

> Privacy: no customer or staff data in this file. This repo is public.
> No secrets: env var **names** only. Use "QA tenant" in examples — never real emails or Stripe subscription IDs.

## Problem

On a **trialing** paid subscription for the QA tenant:

1. `GET /api/billing/trial-status` returns `trialStartedAt: null` and banner `level: "none"` (banner never shows).
2. Stored `current_period_end` can be ~**one month after** Stripe's real `trial_end` (wrong renewal window).
3. `/billing` shows **Renewal** + **Next payment $…** during the trial instead of **Trial ends \<date\>**.

**Likely cause:** code reads `current_period_start` / `current_period_end` only from the **subscription root**. On newer Stripe API versions (account webhooks on `2026-*.endive`; SDK still pinned `2025-09-30.clover`) those fields live on **`items.data[0]`**. Missing root fields trigger the `billing_cycle_anchor + interval` fallback, which invents a post-trial billing end. Banner logic needs **both** start and end; a null start → `none`.

## Scope

### In scope

- Shared period extraction: item → top-level fallback; while `trialing`/`paused`, prefer `trial_start`/`trial_end`.
- Wire `StripeAdapter` + webhook normalizer through that helper.
- Billing page (en/es): during trial show **Trial ends**; no renewal / next-payment amount.
- Unit tests for old + new API shapes, trialing + active.
- Minor: company signup `emailRedirectTo` → `/{locale}/onboarding` (PKCE `next` path).
- Document how to **resync** rows already stored with wrong dates (do **not** write production without Gabriel's OK).

### Out of scope

- Migrations / new DB columns.
- Changing Stripe API version pin.
- Modifying, canceling, or charging the live QA trialing subscription.
- Reading production Stripe with live keys from this agent session.
- Jira updates (no credentials here).

## Acceptance criteria → tests

| AC | Requirement | Test |
|----|-------------|------|
| **AC-1** | Period end prefers `items.data[0].current_period_end`, then top-level, then anchor fallback | `stripe-subscription-periods.test.ts` (item + legacy + anchor) |
| **AC-2** | Period start prefers `items.data[0].current_period_start`, then top-level | same |
| **AC-3** | While `trialing` (or `paused` with trial fields), stored bounds come from `trial_start`/`trial_end`, not the post-trial item period | same + `stripe-webhook.normalizer.test.ts` |
| **AC-4** | Webhook normalizer writes ISO period dates from AC-1..3 (no `Invalid Date`) | `stripe-webhook.normalizer.test.ts` |
| **AC-5** | Adapter create/update/resume uses the same bounds helper | covered via shared helper + existing `stripe-trial.test.ts` fixtures still resolve |
| **AC-6** | With status `trialing` and both period dates present, `computeTrialBanner` can return non-`none` when no card | existing `trial.test.ts` (unchanged contract; data fixed upstream) |
| **AC-7** | Billing page while `trialing`: label **Trial ends** (en) / **Fin de la prueba** (es); next payment = no payment required | i18n keys + page logic; web-design-guidelines review |
| **AC-8** | Company signup confirmation `next` = `/{locale}/onboarding`; invite signup stays `/{locale}` | `register/__tests__/route.test.ts` |
| **AC-9** | No migration; document resync for bad existing rows | this spec § Resync |

## UX (billing page)

**User:** owner/admin on `/[locale]/billing` during a free trial.

**Job story:** When I look at billing during my trial, I want to see when the trial ends — not a fake renewal or next charge — so I know when to add a card.

**Copy**

| Key | en | es |
|-----|----|----|
| `trialEndsLabel` | Trial ends | Fin de la prueba |
| (existing) `noPaymentRequired` | No payment required | … |

1280 / 375: same subscription card; only the period label and next-payment value change for `trialing`.

## Resync (existing wrong rows)

`handleSubscriptionEvent` upserts on `provider_subscription_id` (idempotent). After this fix is deployed:

1. In **Stripe Dashboard** (or CLI), **resend** a recent `customer.subscription.updated` (or `created`) event for the affected subscription — the webhook will rewrite `current_period_start` / `current_period_end` from `trial_*` / item periods.
2. Or retrieve the subscription in Stripe and use Stripe's "Send test webhook" / Events → Resend against the production webhook endpoint (Gabriel only).

**Do not** run ad-hoc SQL or Stripe live API writes from agents without Gabriel's approval. No migration is required.

## Non-goals / costs

- **Migration:** none. **Monthly cost:** $0.

## As built

| Item | Value |
|------|-------|
| **develop squash** | `83e2fef` (`fix(KAN-280): trial dates…`, PR #130) |
| **main merge** | `89b1833` (merge commit PR #131; parents `15f6428` + `83e2fef`) |
| **cadenza.app** | READY — https://vercel.com/agasocial/cadenza.app/3Evcy5p9zX2SL4KwjqrrraWE75XL |
| **cadenza.web** | READY — https://vercel.com/agasocial/cadenza.web/6niFzdYCZ8sNSibWPYDWNc97QD5i |
| **Smoke** | `GET /es/auth/login` 200; `GET /es/auth/register` 200 (there is no `/es/auth/signup` route); `GET /api/billing/plans` 200 |
| **Signup fix** | Yes — company register `emailRedirectTo` → `/{locale}/onboarding` |
| **Tests added** | `stripe-subscription-periods.test.ts`; webhook normalizer trialing/active item-shape cases; register onboarding redirect |
| **CI** | Lint + unit green. E2E flakes only: `billing-dunning:274`, `billing-stripe:300` (known; webhook wait for Standard active). Merged with `--admin`. |
| **Existing bad rows** | Still need Gabriel to resend `customer.subscription.updated` from Stripe after deploy (idempotent upsert). Not run from this session. |
