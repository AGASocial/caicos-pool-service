# KAN-272 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-272 |
| **Status** | Drafted — awaiting Gabriel's approval of `spec.md` |

Docs first. **No product code, no migration, no Vercel / Supabase / Stripe changes from this docs branch.**

## Architecture today

1. **Onboarding** (`/onboarding`) → `POST /api/billing/checkout` → `StripeAdapter.createCheckoutSession` (Checkout Session, `mode: subscription`, no trial, card required).
2. **Billing → Plans** (`/billing/plans`) → `POST /api/billing/subscriptions` → `BillingService.createSubscription` → `StripeAdapter.createSubscription` (Subscription API; supports `trialDays`, unused).
3. **Webhooks** (`/api/webhooks/stripe` → normalizer → `BillingService.handleWebhookEvent`): `checkout.session.completed` (status `active`/`incomplete` from `payment_status`), `customer.subscription.created/updated` (real status), `deleted` (→ Free), `trial_will_end` (→ email, no flag), invoice paid/failed (dunning KAN-148), `payment_method.attached` (logs only).
4. **Access:** `company-access.ts` read-only only for expired Free; `trialing` counts as effective paid.
5. **Layout:** `LayoutWrapper` renders `FreePlanExpiredBanner` under the Navbar.

## Proposed work after approval

1. **Migration (small):** add `paused` to `cadenza_billing_subscriptions_status_check` (+ rollback). Optional data: `features.trial_days = 30` on Standard/Pro (+ rollback removes key). Test DB first, backup ready, only with Gabriel's approval.
2. **Trial start:**
   - `createCheckoutSession`: add optional `trialDays`, `paymentMethodCollection`, `trialEndBehavior`. For eligible paid plans: `subscription_data.trial_period_days=30`, `subscription_data.trial_settings.end_behavior.missing_payment_method='pause'`, `payment_method_collection='if_required'`.
   - `createSubscription`: pass `trialDays=30` + `trial_settings`.
   - Eligibility helper `isTrialEligible(companyBillingUserId)`: no prior paid Stripe subscription row.
3. **Status mapping:** normalizer `paused` → `paused`; add `customer.subscription.paused` / `resumed` to handled events. Checkout completion: `no_payment_required` must not persist `incomplete` over a later `trialing` (prefer subscription events for status).
4. **Access:** `company-access.ts`: latest paid subscription `paused` → `read_only` (code e.g. `TRIAL_PAUSED`), no fresh Free row.
5. **Resume:** in `POST /api/billing/payment-methods` (after attach + default) and in `payment_method.attached` webhook: if the subscription is `paused`, call `stripe.subscriptions.resume(id)`; webhook `customer.subscription.resumed/updated` syncs `active`.
6. **Banner:** new `TrialBanner` in `LayoutWrapper` next to `FreePlanExpiredBanner`, owner/admin only. Level from status + days since trial start / days left to `current_period_end`. Hidden if default payment method exists. i18n en/es.
7. **Plan copy:** `/onboarding` and `/billing/plans` paid cards: "30 days free · then $X / month / technician · No card required"; CTA "Start 30-day free trial".
8. **Emails:** flag `BILLING_TRIAL_EMAILS_ENABLED` (default off). Daily job (new cron or extend an existing daily cron) finds `trialing` subscriptions on day 23 and day 28 with no card → owner email, idempotent (delivery marker or Resend idempotency key `billing/trial-reminder/{subscription}/{day}`). `handleTrialWillEnd` checks the same flag.
9. **Tests:** Jest (adapter params, eligibility, status mapping, access paused, resume, banner levels, email flag); Playwright on Development in Stripe test mode: (a) onboarding trial no card, (b) plans page trial, (c) test clock → day 23/28/30 → paused read-only, (d) add card `pm_card_visa` while paused → active, (e) card on file at end, decline `pm_card_chargeCustomerFail` → dunning. Screenshots 1280/375 en/es; MP4 on `e2e-media`.

## Risks

| Risk | Mitigation |
|------|------------|
| Paused stored as `active` → free full access | Migration + mapping (AC-6) |
| Checkout completion writes `incomplete` for no-card trial | Fix mapping; subscription events authoritative (AC-5) |
| Repeat trials | Eligibility check (AC-3) |
| Emails to customers without approval | Flag default off; Gabriel approves enablement (AC-11) |
| Paused creates Free row | Paused ≠ deleted; no `ensureFreeSubscription` |
| Resume charges immediately | Expected: billing starts on resume; banner explains "Add a card to resume" |

## Rollout

- **Now:** docs branch only.
- **Gate:** Gabriel approves `spec.md` (questions 1–9). ADRs → Accepted.
- **After approval:** migration on test DB → product PR → `develop` → Development / Stripe test mode E2E → production with Gabriel's OK → email flag stays off until Gabriel approves emails. Fill As built.
