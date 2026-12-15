# KAN-283 — Card declines on POST `/api/billing/payment-methods` must not 500

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-283 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-272](https://agasocial.atlassian.net/browse/KAN-272) (add card / resume); [KAN-148](https://agasocial.atlassian.net/browse/KAN-148) (dunning); billing UI `AddPaymentMethodForm` |
| **Status** | Draft — specs only; Gabriel approves before code |
| **PR** | _(none yet — docs branch only)_ |

> Privacy: no customer data. Use "QA tenant". Never log or print Stripe secrets. Tests use Stripe **test PaymentMethod tokens** (`pm_card_*`) — **never raw PANs**.

## What exists today (inventory)

| Piece | Today | Gap |
|-------|-------|-----|
| **Route** | `admin-portal/src/app/api/billing/payment-methods/route.ts` `POST` catch → `errorResponse(..., 500)` for **any** Error | Card declines become 500 |
| **Service** | `BillingService.attachPaymentMethod` → gateway attach → optional `setDefaultPaymentMethod` → DB insert → `resumeSubscriptionIfPaused` | Propagates gateway errors as generic Error |
| **Stripe adapter** | `attachPaymentMethod` / `setDefaultPaymentMethod` use `handleStripeError` which wraps `Stripe.errors.StripeError` into `new Error(\`${defaultMessage}: ${message}\`)` — **drops** `type`, `code`, `decline_code` | Route cannot classify card vs unexpected |
| **Default PM** | `setDefaultPaymentMethod` updates **only** `customer.invoice_settings.default_payment_method` (`stripe.adapter.ts` ~L113–125). Does **not** set `subscription.default_payment_method`. | See Stripe analysis below |
| **Create sub path** | `createSubscription` sets `subscriptionParams.default_payment_method` when a PM is passed; checkout trials often have **no** PM at create time | Attach-later path never backfills subscription default |
| **hasDefaultPaymentMethod** | Reads customer `invoice_settings.default_payment_method` only | Consistent with customer-level default |
| **UI** | `AddPaymentMethodForm.tsx` shows `data.error` toast on non-OK; Elements `createPaymentMethod` errors already client-side | Needs friendly mapped message from API |
| **Tests** | E2E uses `pm_card_visa` / `pm_card_chargeCustomerFail` in trial/dunning specs; no dedicated unit map for decline → 4xx on this route | Add decline matrix |

### Stripe: will customer default alone charge trial end / renewal?

Per [Stripe subscription invoices](https://docs.stripe.com/billing/invoices/subscription), payment method priority when collecting:

1. `invoice.default_payment_method`
2. **`subscription.default_payment_method`**
3. **`customer.invoice_settings.default_payment_method`**
4. Legacy `customer.default_source`

So **yes**: if subscription default is unset, Stripe **falls back** to the customer invoice default. Trial-end and renewal invoices can charge the customer default PM without setting the subscription field.

**Recommendation:** still **also** set `subscription.default_payment_method` when attaching/setting default on a company that has a paid/trialing/paused Stripe subscription (clearer, matches `payment_settings.save_default_payment_method: 'on_subscription'` used at create, avoids edge cases with multiple subscriptions). Mark as recommended hardening in same ticket or immediate follow-up — not a substitute for the 4xx fix.

## Problem

Declined cards (and related Stripe card errors) on add-payment-method currently surface as **HTTP 500**, which looks like an outage, breaks client messaging, and pollutes error monitors. Expected: **4xx** with a stable code and friendly EN/ES message mapped from Stripe `decline_code` / `code`.

## Scope

### In scope

- Classify Stripe card / decline errors → **4xx** (recommend **422** — see ADR; avoid **402** collision with access gates).
- Response body: `{ error, code, declineCode? }` with i18n-friendly server message or stable `code` for client `next-intl` map.
- Preserve **500** only for unexpected failures (DB save after successful Stripe attach, programmer errors, etc.).
- Unit tests with mocked Stripe card errors; optional integration with Stripe test PMs that **fail on attach** (e.g. `pm_card_visa_chargeDeclined`, `pm_card_visa_chargeDeclinedInsufficientFunds`, `pm_card_chargeDeclinedExpiredCard`, `pm_card_chargeDeclinedIncorrectCvc`). Note: `pm_card_chargeCustomerFail` attaches OK and fails on **charge** — different path (dunning).
- Confirm + recommend subscription default PM backfill (code change in plan; Gabriel can approve as same PR).

### Non-goals

- Changing Stripe Elements UI layout.
- Live-mode charges or production Stripe keys.
- Raw card number tests.
- Migrations.

## Análisis UX previo

### Usuario y momento

Owner/admin on `/billing` (or trial banner **Add card**) entering a card that the bank declines. Stressful; must not look like Cadenza is down.

### Job story

When my card is declined, I want a clear message in my language and a chance to try another card — not a generic server error.

### Flujo

1. Owner submits card via `AddPaymentMethodForm` (or equivalent).
2. Stripe.js may fail locally (invalid number) — existing client path.
3. Or PM created → `POST /api/billing/payment-methods` → Stripe attach/customer update declines.
4. API returns **422** + message/code.
5. Toast shows mapped EN/ES string (e.g. "Your card was declined. Try another card.").
6. Form stays open; no fake "success".

### Dónde vive en la navegación

- Existing `/billing` (and trial banner CTA). **No new menu item.**

### Wireframe (texto)

```
Add payment method
┌ Stripe CardElement ──────────────┐
│ ••••  decliné                    │
└──────────────────────────────────┘
  ⚠ Your card was declined. Try another card.   (toast or inline)
[ Cancel ]  [ Add payment method ]
```

### Estados

| State | What the user sees |
|-------|--------------------|
| **Loading** | Button disabled / loading (existing) |
| **Stripe.js validation error** | Existing Elements/toast path |
| **Decline (4xx)** | Friendly mapped message; stay on form |
| **Unexpected (500)** | Generic billing error; stay on form |
| **Success** | Existing success toast; resume paused if applicable |

### Copy (en / es) — map by decline_code / code

| code / decline_code | en | es |
|---------------------|----|----|
| `card_declined` (generic) | Your card was declined. Try another card or contact your bank. | Tu tarjeta fue rechazada. Prueba otra o contacta a tu banco. |
| `insufficient_funds` | Insufficient funds. Try another card. | Fondos insuficientes. Prueba con otra tarjeta. |
| `expired_card` | This card has expired. Use a different card. | Esta tarjeta está vencida. Usa otra tarjeta. |
| `incorrect_cvc` | The security code (CVC) is incorrect. | El código de seguridad (CVC) es incorrecto. |
| `lost_card` / `stolen_card` | This card cannot be used. Try another card. | Esta tarjeta no se puede usar. Prueba con otra. |
| `processing_error` | The card could not be processed. Try again in a moment. | No se pudo procesar la tarjeta. Intenta de nuevo en un momento. |
| fallback card error | We could not add this card. Try another card. | No pudimos agregar esta tarjeta. Prueba con otra. |

Server may return English `error` plus `code`/`declineCode`; client prefers i18n map by code.

### Criterios UX

- [ ] **AC-UX-1:** No new menu item; lives on existing billing add-card flow.
- [ ] **AC-UX-2:** Decline vs unexpected error states distinct.
- [ ] **AC-UX-3:** Toast/inline readable at 375 px.
- [ ] **AC-UX-4:** Error text associated with the form (toast OK if focus returns sensibly).
- [ ] **AC-UX-5:** en/es map defined above.

## Requirements

1. Preserve Stripe error classification through adapter → service → route (do not stringify-away `code` / `decline_code`).
2. Card-like errors → 4xx + stable machine `code`; never 500.
3. Non-card unexpected → 500 (or existing BillingError mapping).
4. Tests use `pm_card_*` / mocked StripeError only.
5. Document subscription default PM recommendation; implement if approved in same change.

## Acceptance criteria

| AC | Requirement | Test |
|----|-------------|------|
| **AC-1** | Simulated `card_declined` on attach → HTTP **422**, not 500 | unit route/service |
| **AC-2** | `insufficient_funds` / `expired_card` / `incorrect_cvc` map to distinct `declineCode` or message keys | unit table |
| **AC-3** | Non-Stripe / unexpected Error still 500 | unit |
| **AC-4** | Response JSON includes stable `code` (e.g. `CARD_DECLINED`) usable by UI i18n | unit |
| **AC-5** | `AddPaymentMethodForm` (or billing page) shows mapped friendly toast for 4xx | component test |
| **AC-6** | No raw PAN in tests; only `pm_card_*` or mocks | review |
| **AC-7** | Spec/plan records: customer default alone is enough for Stripe collection; **recommend** also setting `subscription.default_payment_method` on attach/default | decisions + optional impl task |
| **AC-UX-1…5** | See Análisis UX previo | manual |

## Data model & API

### POST `/api/billing/payment-methods`

Success: unchanged 201.

Decline example:

```json
{
  "error": "Your card was declined. Try another card or contact your bank.",
  "code": "CARD_DECLINED",
  "declineCode": "insufficient_funds"
}
```

Status: **422**.

No DB schema change.

## Edge cases

- Decline on `customers.update` (set default) after attach succeeded: still 4xx to client; consider detaching orphaned PM (open question).
- Resume-after-attach failure: card already saved — `resumeSubscriptionIfPaused` is try/catch soft-fail today → **201 + success toast while still paused** possible; not a decline (open question).
- PayU gateway: unchanged unsupported path.
- Idempotent re-submit after decline: allowed.
- Issuer-decline test PMs often **cannot attach** at all (attach throws) — that is this ticket’s 500→422 path. Charge-fail tokens (`pm_card_chargeCustomerFail`) are out of scope except as contrast.

## Open questions (with recommendations)

1. **402 vs 422?**  
   **Rec:** **422**. Product already uses **402** for `FREE_PLAN_EXPIRED` / `TRIAL_PAUSED` (`company-access.ts`); billing write allowlist treats 402 as access/read-only. Card declines are input/payment-instrument failures, not account access mode. Prefer 422 + `code: CARD_DECLINED` so clients do not confuse decline with paused/expired Free.

2. **Also set `subscription.default_payment_method`?**  
   **Rec:** **Yes** when a non-free Stripe subscription id exists for the user (trialing/paused/active/past_due). Customer default alone is enough for Stripe collection priority; dual-set matches create-sub + dunning E2E and avoids null subscription PM.

3. **Detach PM if attach succeeds but setDefault declines?**  
   **Rec:** Best-effort detach + 422; avoid orphaned non-default methods when `setAsDefault` was required.

4. **Server locale for `error` string?**  
   **Rec:** Return stable `code`/`declineCode`; let client i18n. Optional `Accept-Language` / `x-locale` message as convenience.

5. **Resume charge fails after successful attach (soft-fail 201)?**  
   **Rec:** Out of scope for the 500→422 decline fix; track separately — return a distinct code (e.g. `RESUME_PAYMENT_FAILED`) or keep soft-fail but surface banner. Do not call attach success a decline.

## As built

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-283
