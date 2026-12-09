# KAN-272 — 30-day free trial on paid plans, no card up front (pause at the end)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-272 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-29](https://agasocial.atlassian.net/browse/KAN-29) (checkout flow); [KAN-147](https://agasocial.atlassian.net/browse/KAN-147) (Free expiry → read-only + banner); [KAN-148](https://agasocial.atlassian.net/browse/KAN-148) (dunning, 14-day grace) |
| **Status** | Built — approved by Gabriel Dec 8, 2026; in production Dec 8, 2026 |
| **PR** | [#114](https://github.com/AGASocial/caicos-pool-service/pull/114) → `develop`; [#115](https://github.com/AGASocial/caicos-pool-service/pull/115) → `main` |

> Privacy: no customer or staff data in this file. This repo is public.
>
> No secrets here: env var **names** only.

**Top priority:** the scheduled Instagram posts already promise "30 días gratis". Today checkout charges immediately.

**Decision (Gabriel, 8 Dec 2026, overrides the earlier "card up front" version):**
- 30-day free trial on **paid plans only** (Standard $14.99, Pro $24.99 per technician / month). **No card up front.**
- Stripe trial with no payment method: `trial_settings.end_behavior.missing_payment_method = pause`.
- In-app banners asking for a card from **day 1**, more prominent from **day 23**, **red in the last 3 days**. Bilingual (en/es) via i18n. Existing layout, no new menu items.
- Trial emails on **days 23 and 28**, behind a flag **off by default**. Gabriel approves before any customer email.
- Day 30 without a card → subscription **paused**, no data deleted; adding a card **reactivates** it.
- The **Free plan stays unchanged**. Test in Stripe test mode first (4242 / `pm_card_*`), then production.

This docs branch adds no application code, no migration, and no Vercel / Supabase / Stripe setting.

## What exists today (inventory, 8 Dec 2026, `origin/main` `a5820aa`)

| Piece | Today | Gap for this ticket |
|-------|-------|---------------------|
| **Plans data** | `cadenza_billing_plans`: no `trial_days` column. `trial_days` only ever lived inside `features` (jsonb). Production: Standard and Pro have **no** `trial_days` key; 3 inactive legacy plans have `trial_days: 0`. Free has `plan_duration_days: 30` (Free expiry, KAN-147, unrelated). | No plan offers a trial. |
| **Signup → paid** | `/onboarding` → `POST /api/billing/checkout` → **Stripe Checkout Session** (`mode: subscription`). No trial params, so the card is required and charged now. | Needs trial + `payment_method_collection=if_required` + pause end behavior. |
| **Billing → Plans** | `/billing/plans` (Stripe gateway) → `POST /api/billing/subscriptions` → **Subscription API** (`stripe.subscriptions.create`). The adapter accepts `trialDays` and sets `trial_period_days`, but **no caller passes it**. | Second path that must also start the trial. |
| **Webhooks** | `checkout.session.completed` → `subscription.created` with status `active` if `payment_status = paid`, else **`incomplete`**. A no-card trial session is `no_payment_required` → would be stored as `incomplete`. `customer.subscription.created/updated` then write the real Stripe status. | Fix the checkout mapping for `no_payment_required`; rely on subscription events for status. |
| **`paused` status** | Normalizer maps Stripe `paused` → **`active`**. DB CHECK `cadenza_billing_subscriptions_status_check` allows `active, past_due, canceled, incomplete, trialing, unpaid` — **no `paused`**. `customer.subscription.paused/resumed` are not handled. | A paused trial would look active → full paid access with no card. Must store `paused`. |
| **Access** | `company-access.ts`: read-only only when an active **Free** row is expired; otherwise `full`. `limits.ts`, `subscription-utils.ts`, photo archive treat `active, trialing, past_due` as effective. | `trialing` = full paid access (good). `paused` must become read-only. |
| **Cancel → Free** | `customer.subscription.deleted` → tier `free` + `ensureFreeSubscription` (fresh Free period). | Paused must **not** create a fresh Free period. |
| **Trial-ending email** | `customer.subscription.trial_will_end` → `handleTrialWillEnd` → `sendTrialEndingEmail` (en/es), **no flag**. Copy says "Add a payment method to continue" (fits no-card). Stripe sends this event **3 days before** trial end (≈ day 27). | No trial exists today, so it does not fire today. Must go behind the email flag; days 23/28 need a daily job. |
| **Banners** | `FreePlanExpiredBanner` is rendered in `LayoutWrapper` under the Navbar (amber, i18n, link to `/billing/plans`). | Pattern to reuse for the trial banner. |
| **Add card** | `/billing` has `AddPaymentMethodForm` (Stripe Elements) → `POST /api/billing/payment-methods`; also the Stripe customer portal (`/api/billing/portal`). `payment_method.attached` webhook handler only logs. | Hook "card added → resume paused subscription". |
| **Crons** | `vercel.json`: grace expirations daily 07:30, among others. | Candidate for the daily trial-email job. |

## Análisis UX previo

### Usuario y momento

The **owner** signs up, picks Standard or Pro, and starts working right away with no card. During the 30 days the owner sees a banner reminding them to add a card. Near the end it gets louder. If day 30 passes without a card, the account becomes read-only (data kept) and the banner asks for a card to resume.

### Job story

When I start using Cadenza, I want to try the paid plan for 30 days without entering a card, and be reminded in time before it stops, so that I can decide with real use and never lose my data.

### Flujo

1. Register → `/onboarding` shows Free / Standard / Pro. Standard and Pro say **"30 days free, then $X / technician / month · No card required"**.
2. Owner picks Standard or Pro → Stripe Checkout opens in trial mode with **no card field** → "Start trial".
3. Back in the app: subscription `trialing`, full paid features. Banner (info): "Your free trial ends on {date}. Add a card so your service doesn't stop." [Add card].
4. Day 23–27: banner becomes prominent (amber). Day 28–30: banner turns red, "Your trial ends in {n} days".
5. Owner clicks **Add card** → existing `/billing` payment-method form (or Stripe portal).
6. Day 30 without a card → Stripe pauses → app read-only → banner (red): "Your trial ended. Your data is safe. Add a card to resume."
7. Owner adds a card → subscription resumes automatically → full access, billing starts.

### Dónde vive en la navegación

- Banner: existing dashboard layout (`LayoutWrapper`, under the Navbar, same slot as `FreePlanExpiredBanner`). **No new menu item, no new route.**
- Plan copy: existing `/onboarding` and `/billing/plans`. Add card: existing `/billing`.
- Shown to **owner/admin** only (billing roles); not technicians.

### Wireframe (texto)

1280 px — plan cards (`/onboarding`, `/billing/plans`):

```
┌──────────── Free ────────────┐ ┌──────── Standard ─────────┐ ┌────────── Pro ──────────────┐
│ $0                           │ │ 30 days free              │ │ 30 days free                │
│                              │ │ then $14.99 / month / tech│ │ then $24.99 / month / tech  │
│                              │ │ No card required          │ │ No card required            │
│ [ Start with Free ]          │ │ [ Start 30-day free trial]│ │ [ Start 30-day free trial ] │
└──────────────────────────────┘ └───────────────────────────┘ └─────────────────────────────┘
```

1280 px — banner under the Navbar:

```
Day 1–22  (info, neutral)  ℹ Your free trial ends on Jan 7. Add a card so your service doesn't stop.        [Add card]
Day 23–27 (prominent, amber) ⚠ 7 days left in your free trial (ends Jan 7). Add a card so your service doesn't stop. [Add card]
Day 28–30 (urgent, red)   ⛔ Your free trial ends in 2 days (Jan 7). Add a card now so your service doesn't stop. [Add card]
Paused    (urgent, red)   ⛔ Your trial ended. Your data is safe. Add a card to resume full access.          [Add card]
```

375 px — plan cards stack vertically, Free → Standard → Pro. Banner text wraps to 2–3 lines, the **Add card** button goes full width under the text. No horizontal overflow.

Stripe Checkout (hosted, trial, no card): Stripe shows the trial line "30 days free" and a "Start trial" button with no card fields (`payment_method_collection=if_required`). Optional `custom_text` "No card required today."

### Estados: vacío / carga / error

| State | What the owner sees |
|-------|---------------------|
| **Loading** | Plan cards and banner render nothing until subscription data loads (no flicker of a wrong banner). |
| **Empty** (no subscription / Free) | No trial banner. Free plan as today. |
| **Error** creating the trial (Stripe/API) | Existing error toast on the plan card; owner stays on the page and can retry. No partial subscription. |
| **Error** adding a card | Existing payment-method form error; banner stays. |
| **Card declined at resume** | Paused stays paused / goes `past_due` per Stripe; banner asks to update the card. Dunning (KAN-148) applies only once billing has started. |
| **Read-only (paused)** | Banner red; mutating actions return 402 (same guard as KAN-147); billing pages stay usable. |

### Copy (en / es)

| Key | en | es |
|-----|----|----|
| `trialPlanBadge` | 30 days free | 30 días gratis |
| `trialThenPrice` | then {price} / month / technician | luego {price} / mes / técnico |
| `trialNoCardRequired` | No card required | No necesitas tarjeta |
| `trialStartCta` | Start 30-day free trial | Empezar prueba gratis de 30 días |
| `trialBannerInfo` | Your free trial ends on {date}. Add a card so your service doesn't stop. | Tu prueba gratis termina el {date}. Agrega una tarjeta para que tu servicio no se detenga. |
| `trialBannerProminent` | {days} days left in your free trial (ends {date}). Add a card so your service doesn't stop. | Te quedan {days} días de prueba gratis (termina el {date}). Agrega una tarjeta para que tu servicio no se detenga. |
| `trialBannerUrgent` | Your free trial ends in {days} days ({date}). Add a card now so your service doesn't stop. | Tu prueba gratis termina en {days} días ({date}). Agrega una tarjeta ahora para que tu servicio no se detenga. |
| `trialBannerPaused` | Your trial ended. Your data is safe. Add a card to resume full access. | Tu prueba terminó. Tus datos están seguros. Agrega una tarjeta para reanudar el acceso completo. |
| `trialAddCardCta` | Add card | Agregar tarjeta |
| Email day 23 / 28 | Subject: Your Cadenza free trial ends on {date} — Body: Add a card before {date} so your service doesn't stop. No data will be deleted. [Add card] | Asunto: Tu prueba gratis de Cadenza termina el {date} — Cuerpo: Agrega una tarjeta antes del {date} para que tu servicio no se detenga. No se borrará ningún dato. [Agregar tarjeta] |

### ¿Lo puede hacer el agente de operaciones?

Later: the ops agent could answer "when does my trial end?" and link to add a card. Out of scope here.

### Criterios UX

- **AC-UX-1:** No new menu item or route. Banner lives in the existing layout slot; plan copy on existing `/onboarding` and `/billing/plans`; add card on existing `/billing`.
- **AC-UX-2:** Flow as above: pick paid plan → Checkout without card → trialing with banner → add card from banner → (paused →) resumed.
- **AC-UX-3:** Banner levels: day 1–22 info, day 23–27 prominent (amber), day 28–30 urgent (red), paused red. Banner hidden when a card is on file, when not trialing/paused, and for technicians.
- **AC-UX-4:** 1280 and 375 layouts as in the wireframe; no horizontal overflow at 375.
- **AC-UX-5:** en/es parity for every new key (banner, plan copy, emails).

## Problem

Checkout charges immediately and no plan has a trial, while marketing already promises 30 days free. Gabriel decided on a no-card 30-day trial that pauses at the end. The code can create trials (adapter `trialDays`) but never does, and it cannot represent Stripe's `paused` status (mapped to `active`, not allowed by the DB CHECK). The existing trial-ending email has no flag.

## Scope

### In scope
- Start a 30-day trial with no payment method on Standard and Pro, in **both** paths (Checkout Session and Subscription API).
- `trial_settings.end_behavior.missing_payment_method = pause`.
- Store and handle `paused`; paused = read-only, data kept, no fresh Free period.
- Auto-resume when a card is added (app form or portal).
- Trial banner with 3 levels + paused state, en/es.
- Trial emails on days 23 and 28 behind `BILLING_TRIAL_EMAILS_ENABLED` (default off); gate the existing `trial_will_end` email with the same flag.
- One trial per company.
- Plan copy "30 days free, then $X".

### Non-goals
- Free plan changes. Price changes. Retroactive trials for existing paid subscriptions.
- Card up front. Yearly/legacy plans (inactive).
- Ops-agent trial tools. New menu items.
- Turning on any Stripe Dashboard email or setting.

## Requirements

1. **Trial start (Checkout, onboarding):** for paid plans, add `subscription_data.trial_period_days = 30`, `subscription_data.trial_settings.end_behavior.missing_payment_method = 'pause'`, `payment_method_collection = 'if_required'`.
2. **Trial start (Subscription API, `/billing/plans`):** pass `trialDays = 30` and the same `trial_settings`.
3. **Eligibility:** trial only if the company never had a paid Stripe subscription (any status, including canceled/paused). Otherwise normal paid checkout (card required).
4. **Status `paused`:** migration adds `paused` to the status CHECK; normalizer maps Stripe `paused` → `paused`; handle `customer.subscription.paused` / `resumed`.
5. **Access:** `trialing` = full paid features (already). `paused` = company **read-only** (KAN-147 guard, 402 on writes), data kept, billing pages usable, no fresh Free row.
6. **Resume:** when a payment method is attached (app `POST /api/billing/payment-methods` or `payment_method.attached` webhook) and the subscription is `paused`, set it as default and call Stripe `subscriptions.resume`. Also possible from the Stripe portal ("Start subscription").
7. **Banner:** computed from status + `current_period_end` (= trial end while `trialing`). Day = days since trial start; levels per AC-UX-3. Hidden if a default payment method exists.
8. **Emails:** daily job sends day-23 and day-28 reminders to the company owner, only if `BILLING_TRIAL_EMAILS_ENABLED=true`, idempotent per subscription and day. Existing `trial_will_end` email behind the same flag (and not duplicated with day 28).
9. **Upgrade/downgrade during trial:** Standard ↔ Pro and seat changes keep the same trial end (Stripe default); no charge during trial.
10. **Dunning:** paused trial creates no invoice → no dunning. Dunning (KAN-148) applies only after billing starts (card on file at trial end, or after resume) and a payment fails.
11. **Free plan unchanged.**

## Acceptance criteria

- **AC-1.** Onboarding → Standard or Pro → Stripe Checkout (test mode) shows a trial with no card field; completing it creates a `trialing` subscription for 30 days with `missing_payment_method=pause`.
- **AC-2.** `/billing/plans` → Standard or Pro (Subscription API path) creates a `trialing` subscription for 30 days with the same end behavior, no card.
- **AC-3.** A company that already had a paid subscription gets no new trial (card required / normal checkout).
- **AC-4.** While `trialing`, the company has full paid-plan features and limits.
- **AC-5.** Checkout completion for a no-card trial never stores the subscription as `incomplete` after the subscription events arrive; final status is `trialing`.
- **AC-6.** At trial end without a card, Stripe pauses; the DB stores `paused`; the company is read-only (writes 402), data intact, no new Free row.
- **AC-7.** Adding a card while paused resumes the subscription automatically (status `active`), and full access returns.
- **AC-8.** At trial end with a card on file, Stripe charges normally (status `active`); if it fails, KAN-148 dunning applies.
- **AC-9.** Banner: info day 1–22, prominent day 23–27, red day 28–30, red paused; hidden with a card on file or for technicians; en/es.
- **AC-10.** Plan cards for Standard and Pro show "30 days free / then $X / month / technician / No card required"; Free unchanged.
- **AC-11.** Trial emails (day 23, day 28) and the `trial_will_end` email are **not sent** while `BILLING_TRIAL_EMAILS_ENABLED` is unset/false; when true (test only, QA owner), each is sent once.
- **AC-12.** Plan or seat change during trial keeps the trial end date.
- **AC-13.** Free plan behavior (expiry, read-only, banner) unchanged.
- **AC-14.** Tests run against Development / Stripe test mode only, with 4242 or `pm_card_*`. No production or live-mode change without Gabriel's OK.
- **AC-UX-1…5.** As in Análisis UX previo.

## Data model & migration (describe only — do not apply)

**Schema migration needed (small):** allow `paused`.

```sql
-- up (proposed)
ALTER TABLE public.cadenza_billing_subscriptions
  DROP CONSTRAINT IF EXISTS cadenza_billing_subscriptions_status_check;
ALTER TABLE public.cadenza_billing_subscriptions
  ADD CONSTRAINT cadenza_billing_subscriptions_status_check
  CHECK (status IN ('active','past_due','canceled','incomplete','trialing','unpaid','paused'));
```

```sql
-- rollback (proposed): only if no row is 'paused'
UPDATE public.cadenza_billing_subscriptions SET status = 'canceled' WHERE status = 'paused'; -- decide per case
ALTER TABLE public.cadenza_billing_subscriptions
  DROP CONSTRAINT IF EXISTS cadenza_billing_subscriptions_status_check;
ALTER TABLE public.cadenza_billing_subscriptions
  ADD CONSTRAINT cadenza_billing_subscriptions_status_check
  CHECK (status IN ('active','past_due','canceled','incomplete','trialing','unpaid'));
```

**Plan data (optional):** `features.trial_days = 30` on Standard and Pro, so the UI and checkout read the length from data. Alternative: a code constant `PAID_TRIAL_DAYS = 30`. Recommendation: data (one idempotent UPDATE, rollback = remove the key). No column added.

**Trial dates:** no new column needed if `current_period_end` = trial end while `trialing` (verify in test mode). If not reliable, add nullable `trial_ends_at` (with rollback `DROP COLUMN`).

**Repeat-trial check:** no new column; look for any prior paid Stripe subscription row of the company's billing owner (canceled rows are kept).

Applied only after Gabriel approves this spec, with backup/rollback ready, test DB first.

## Costs

- **Stripe:** no fee for trials or pausing. Card processing fees only when billing starts. Stripe's own trial reminder emails: leave Dashboard settings unchanged.
- **Resend:** 2 emails per trial (days 23, 28), only with the flag on. At today's volume (≈2 real companies) ≈ $0.
- **Supabase / Vercel:** one small constraint migration; one daily cron reusing an existing schedule or a new one (within plan). ≈ $0.
- **Total expected: $0/month.**

## Rollback

1. Stop new trials: revert the product PR or set the trial length to 0 (data key removed). Existing trialing subscriptions keep their trial in Stripe.
2. Emails: flag off (default).
3. Migration: rollback SQL above (after checking no `paused` rows).
4. Paused companies: resume manually in Stripe or let them add a card.

## Edge cases

- `checkout.session.completed` with `no_payment_required` → must not leave `incomplete`.
- Webhook order: subscription events vs checkout event.
- Owner cancels during trial → canceled → Free flow as today; no second trial later.
- Card added during trial (before day 30) → banner hidden; at day 30 Stripe charges normally.
- Card added after pause via portal → portal resumes; webhook `resumed` syncs DB.
- Trial day counting in company timezone vs UTC: use dates in the company/owner timezone for banner text; thresholds by elapsed days.
- Existing paid customers (Standard/Pro active): untouched.

## Recomendaciones y preguntas para Gabriel

1. **End behavior: pause (baseline from Cadenza) vs cancel?**
   **Recommendation:** **Pause.** Same subscription resumes when a card is added; nothing is deleted. Cancel would end it and send the account to a fresh Free period.
2. **Access while paused?**
   **Recommendation:** **Read-only**, same as expired Free (KAN-147): view everything, no writes, billing pages open, banner red. Data kept.
3. **"Adding a card reactivates automatically":** Stripe does **not** resume a paused subscription by itself when a card is attached.
   **Recommendation:** our code resumes it: on card attach (app form or `payment_method.attached` webhook) if the subscription is `paused`, call `subscriptions.resume`. The portal's "Start subscription" also works.
4. **Trial length source: data (`features.trial_days = 30`) or code constant?**
   **Recommendation:** data, so it can be changed without a deploy.
5. **One trial per company?**
   **Recommendation:** Yes, based on any prior paid Stripe subscription of the company.
6. **Existing `trial_will_end` email (day ≈27) — keep it behind the same flag, or drop it in favor of days 23 and 28?**
   **Recommendation:** Keep the handler but behind `BILLING_TRIAL_EMAILS_ENABLED`; when enabled, skip it if it would duplicate day 28. No customer email until you approve.
7. **Banner audience: owner/admin only?**
   **Recommendation:** Yes; technicians don't manage billing.
8. **Existing paying customers get a trial?**
   **Recommendation:** No.
9. **Release:** Development + Stripe test mode first, then production with your OK?
   **Recommendation:** Yes. Given the Instagram posts, approve the spec today so the product PR can follow right away.

## AC → test traceability

| AC | Tests |
|----|-------|
| AC-1 | Jest checkout route (trial params, `if_required`, pause); Playwright E2E (a) onboarding → Checkout no card → trialing |
| AC-2 | Jest subscriptions route / adapter (`trialDays`, `trial_settings`); Playwright (b) |
| AC-3 | Jest eligibility (prior paid row → no trial) |
| AC-4 | Jest `limits.ts` / `subscription-utils.ts` trialing |
| AC-5 | Jest normalizer `checkout.session.completed` `no_payment_required` |
| AC-6 | Jest normalizer `paused` → `paused`; company-access paused → read-only; Playwright (c) trial end via Stripe **test clock** → paused → 402 |
| AC-7 | Jest resume on card attach (`pm_card_visa`); Playwright (d) add card while paused → active |
| AC-8 | Jest invoice.payment_failed after trial → dunning path; Playwright (e) card on file at end (`pm_card_visa`, `pm_card_chargeCustomerFail`) |
| AC-9 | Component test banner levels; Playwright screenshots 1280/375 en/es |
| AC-10 | Component test plan cards; i18n parity test |
| AC-11 | Jest flag off → mailer not called (`trial_will_end`, day 23/28 job); flag on → once |
| AC-12 | Jest update subscription during trial keeps trial end |
| AC-13 | Existing KAN-147 tests |
| AC-14 | E2E config targets Development; test-mode keys only |
| AC-UX-1…5 | Navigation test, screenshots 1280/375, i18n parity |

## As built

- **What shipped:** a 30-day free trial on Standard and Pro with no card up front. At day 30 without a card the subscription pauses: the company goes read-only and keeps its data. Adding a card resumes it at once.
  - **Trial start:** both paths, the onboarding Checkout Session and `/billing/plans` (Subscription API). `trial_period_days` comes from `features.trial_days` (30 on `plan_necessary_month` and `plan_pro_month`), with `payment_method_collection=if_required` and `trial_settings.end_behavior.missing_payment_method=pause`. `src/lib/billing/trial.ts` (`getPlanTrialDays`, `isTrialEligible`, `computeTrialBanner`). One trial per company. Companies that already paid get none. Callers can opt out with `trial: false` (the existing billing E2E do).
  - **Webhooks:** Stripe `paused` → `paused`. `customer.subscription.paused/resumed` are handled as updates. A $0 trial checkout (`no_payment_required`, or `paid` with `amount_total = 0` on older API versions) → `trialing`. Checkout-derived events no longer overwrite the status of an existing row, because `customer.subscription.*` is authoritative. A $0 trial-opening `invoice.paid` no longer flips `trialing` → `active`.
  - **Paused:** `TRIAL_PAUSED` read-only in `company-access.ts`, 402 on writes. `/api/billing/access-mode` returns `code`.
  - **Resume:** adding a card (`/api/billing/payment-methods`, or `payment_method.attached`) calls `subscriptions.resume` (`billing_cycle_anchor=now`). Stripe leaves the resume invoice unattempted with a pending update, so the adapter pays it immediately and access returns without waiting about an hour.
  - **UI:** `TrialBanner` for owner/admin in the existing layout, en/es: info from day 1, prominent from day 23, red `role=alert` for the last 3 days, plus a paused state with **Add card** → `/billing`. Trial copy on onboarding, plans and billing. No new menu items.
  - **Reminders:** daily cron `/api/cron/process-trial-reminders` (`0 14 * * *`, `CRON_SECRET`) for days 23 and 28, behind `BILLING_TRIAL_EMAILS_ENABLED` (**off**). `trial_will_end` emails are gated by the same flag. No customer emails were sent.
  - **Migration:** `supabase/migrations/20261208190002_billing_trial_paused_status.sql` adds `paused` to the status CHECK and sets `trial_days=30`. Applied via Supabase MCP on Dec 8, 2026 at 1:00 PM CT (shared DB). Rollback: `supabase/migrations/rollback/20261208190002_billing_trial_paused_status_rollback.sql`. Resolve any `paused` rows before running it.
- **PR:** [#114](https://github.com/AGASocial/caicos-pool-service/pull/114) squash `acd83f3` → `develop`. [#115](https://github.com/AGASocial/caicos-pool-service/pull/115) merge `8e10eb1` → `main`.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-272
- **E2E recording:** https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-272-trial-30-days.mp4
- **Tests:** Jest 131 suites / 1142 tests. `e2e/billing-trial.spec.ts` 2/2 locally against Development (Stripe test mode, `pm_card_visa`, throwaway `qa-billing-trial*` owners). Regression `billing-stripe` + `billing-dunning` 10/10 locally. CI on #114 and #115 was green, with no `--admin`.
- **Notes / deltas from this spec:**
  - Test clocks were not used. The E2E backdates the QA row for the day-23/28 banners and ends the trial with `trial_end=now` to pause it.
  - An admin (non-owner) who adds a card attaches it to their own Stripe customer (existing per-user customer design). Resume applies to the company's billing user.
  - For production, the Stripe webhook endpoint must send `customer.subscription.paused`, `customer.subscription.resumed` and `payment_method.attached`.

| Onboarding | Last 3 days | Paused | 375 px (es) |
|---|---|---|---|
| ![](https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-272-trial-30-days-onboarding-1280.png) | ![](https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-272-trial-30-days-1280.png) | ![](https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-272-trial-30-days-paused-1280.png) | ![](https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-272-trial-30-days-375-es.png) |
