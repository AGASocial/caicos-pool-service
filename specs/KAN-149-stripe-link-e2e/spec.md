# KAN-149 — E2E de Stripe Link en checkout (modo test)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-149 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) (Playwright suite); [KAN-66](https://agasocial.atlassian.net/browse/KAN-66) (QA seed); billing E2E `billing-stripe` / `billing-trial` |
| **Status** | PO-reviewed — pending Gabriel's approval for code |
| **PR** | _(docs-only on this branch; product PR after Gabriel approves)_ |

> **PO review (Cadenza), 2026-12-10:** questions 1–5 answered by the PO (see *Preguntas* below and `decisions.md` ADR-005..009). Nothing in this ticket stays open for Gabriel except the final approval of `spec.md` before code.
>
> Privacy: no customer or staff data in this file. This repo is public.
>
> No secrets here: env var **names** only. Stripe **test mode** only. No live charges.

**Docs-only:** this folder adds no application code, no migration, and no Vercel / Supabase / Stripe Dashboard change.

## What exists today (inventory, `origin/develop`)

| Piece | Today | Gap for this ticket |
|-------|-------|---------------------|
| **Checkout** | `POST /api/billing/checkout` → Stripe Checkout Session (`mode: subscription`). Hosted Checkout already surfaces Link (Save my info / Link) in test mode. | No E2E that **pays with Link** and asserts activation. |
| **Card E2E** | `admin-portal/e2e/billing-stripe.spec.ts` upgrades Free → Standard with classic card / Payment Element; **explicitly unchecks** Link (`linkOptIn`, `#enableStripePass`). Asserts `cs_test_` session prefix. | Link path is deliberately avoided. |
| **Trial E2E** | `billing-trial.spec.ts` uses no-card trial + later `pm_card_visa` via app API. | Not Link. |
| **CI** | `.github/workflows/e2e-qa.yml` runs `billing-stripe` (+ free/dunning) against Vercel preview. | Link suite not included; Link in headless CI may be flaky. |
| **PaymentMethods** | Standing rule: prefer `pm_card_*` test tokens; never log PANs. Hosted Checkout still types Stripe **test** PANs into Stripe’s iframe (existing pattern). | Link flow should prefer OTP / Link wallet over typing a PAN when Stripe UI allows. |
| **Admin menu** | N/A for a test-only ticket. | Must not add menu items. |

## Análisis UX previo

N/A for product UI — this ticket adds/extends an automated E2E path only. No admin-portal or technician-app screens change. Checkout UI remains Stripe-hosted.

### Usuario y momento

N/A (QA / CI actor). The exercise simulates an **owner** completing paid checkout via Stripe Link in test mode.

### Job story

When I ship billing changes, I want an automated Stripe Link checkout path in test mode, so that Link regressions are caught before production without real charges.

### Flujo

1. Create a throwaway `qa-billing-link-*@cadenzaops.com` owner (same pattern as `billing-stripe`).
2. Call `POST /api/billing/checkout` with a paid plan and `trial: false` (pay now; Link needs a payment method).
3. Open the Checkout URL (`cs_test_…` only; abort otherwise).
4. Complete payment via **Stripe Link** (test mode: enrol or return with test OTP `000000` per Stripe docs — not a live phone/email).
5. Land back in the app; wait for webhooks; assert subscription plan + `status` (`active` for pay-now).
6. Cleanup: cancel the paid test subscription, then delete the throwaway tenant + Stripe test customer (existing `qa:billing-cleanup` / helpers).

### Dónde vive en la navegación

- **No new menu item, no new route, no product UI.** Lives only under `admin-portal/e2e/` (+ optional docs note in `docs/QA.md`).

### Wireframe (texto)

N/A (Stripe-hosted Checkout). Conceptual test steps:

```
[qa-billing-link owner] → /billing/plans or onboarding checkout
        → Stripe Checkout (cs_test_*)
        → Link authenticate (test OTP 000000) / Link pay
        → return URL → app shows paid plan + active
```

### Estados: vacío / carga / error

| State | What the test asserts |
|-------|------------------------|
| **Loading** | Wait for Checkout iframe / Link UI; timeout fails the test (no silent pass). |
| **Empty** | N/A. |
| **Error** (live session / non-`cs_test_`) | Hard abort before pay. |
| **Error** (Link unavailable / CAPTCHA / blocked automation) | Fail the test (or skip only locally with a documented reason); never fall back to live mode. |
| **Success** | App shows correct plan; DB/`/api/billing` status `active` (pay-now). |

### Copy (en / es)

N/A — no product copy changes.

### ¿Lo puede hacer el agente de operaciones?

No.

### Criterios UX

- **AC-UX-1:** N/A, no UI — no new menu item or route.
- **AC-UX-2:** N/A, no UI — empty/loading/error are test assertions only (table above).
- **AC-UX-3:** N/A, no UI — no layout breakpoints for product screens.
- **AC-UX-4:** N/A, no UI — no WCAG work in this ticket.
- **AC-UX-5:** N/A, no UI — no en/es product copy.

## Problem

Card checkout and the customer portal are covered in E2E; **Stripe Link is not**. Existing specs actively uncheck Link to keep card flows stable. Without a dedicated Link path, Link regressions (Checkout layout changes, webhook mapping, return URL) can ship unnoticed. Must stay in Stripe **test mode** with no real charges.

## Scope

### In scope

- One repeatable Playwright E2E that pays with **Stripe Link** in test mode and asserts subscription activation (plan + status).
- Hard safety: abort unless Checkout session id starts with `cs_test_`; use throwaway `qa-billing-link-*` tenants only; cleanup after.
- Document Link test-mode limitations (OTP `000000`, headless/CI flakiness, local-first policy).
- Run the new spec **locally on the Mac against Development** by default. It enters `e2e-qa.yml` only as a **non-blocking `workflow_dispatch`**, and only after **3 green runs on the Mac** (PO decision, question 1). It is **never a required check**.
- Cancel the paid test subscription the test creates (cleanup, AC-8).

### Non-goals

- Product UI / copy / menu changes.
- Live-mode Stripe, real cards, real Link accounts tied to personal phones.
- Changing trial (KAN-272) or dunning (KAN-148) behavior.
- Migrations, new secrets, Vercel production env changes.
- Making the Link spec a required status check, or adding it to the blocking `e2e-qa.yml` run.
- Video recording (screenshots only).
- Replacing the existing card E2E (keep Link opt-out there).

## Requirements

1. New Playwright file (recommended name `admin-portal/e2e/billing-stripe-link.spec.ts`) or a clearly named `test.describe` isolated from the card helpers that uncheck Link.
2. Tenant: throwaway `qa-billing-link-{runId}@cadenzaops.com` (or reuse billing QA helpers with a distinct prefix). Never the shared QA company for paid Link charges if that would collide with CI seed — prefer throwaway billing tenants like `billing-stripe`.
3. Checkout: paid plan, **`trial: false`** so Checkout collects a payment method via Link (trial no-card path is not Link).
4. Safety gate: `sessionId.startsWith('cs_test_')` or abort. Stripe key if used must be `sk_test_`.
5. Payment: complete via Link in test mode. **Variant:** use whichever variant the spike shows is stable; default is **enrol once per run** with Stripe test data and OTP `000000` (returning-user flow only if the spike proves a stable test identity). Document in `docs/QA.md` which variant was kept. The test card is typed **only into Stripe’s own fields** (never in app code or `fill()` on app-origin inputs) and is **never logged** (no `console.log`, no annotations, no filenames).
6. Post-pay: wait for webhook-driven activation; assert plan id/tier and `status === 'active'` in app and/or DB via service role (same patterns as `billing-stripe`).
7. Cleanup: **cancel the paid test subscription** the test creates (Stripe test mode), then delete throwaway auth users + Stripe test customers (existing cleanup scripts/helpers). Cancellation happens before customer deletion and also on test failure (`afterAll`).
8. Docs: short section in `docs/QA.md` — how to run, OTP, CI limitations.
9. Artifacts: **screenshots only, no video** (PO decision, question 5): Checkout Link step + post-activation billing page. Small QA PR under the KAN-150 media rule; never video in CI.

## Acceptance criteria

- **AC-1:** Playwright opens a `cs_test_` Checkout Session and completes payment using **Stripe Link** (test mode), not the card-only path that unchecks Link.
- **AC-2:** After return + webhook settle, the company/owner subscription shows the expected paid plan and `status` `active`.
- **AC-3:** The test is repeatable locally against Development (documented command). Any Link/CI limitations and the Link variant kept (enrol-once vs returning-user) are documented in `docs/QA.md`.
- **AC-4:** Hard abort if session is not test mode; no live keys; no production URL as default target.
- **AC-5:** Throwaway tenant cleaned up; no writes outside that tenant / Stripe test customer.
- **AC-6:** Existing `billing-stripe` / trial / dunning specs still pass (Link remains unchecked there).
- **AC-7:** Secrets (`QA_*_PASSWORD`, `STRIPE_TEST_SECRET_KEY`, bypass) never appear in logs, screenshots filenames, or chat; password entry follows existing evaluate/mask patterns.
- **AC-8:** Cleanup cancels the paid test subscription created by the test (Stripe test mode); after cleanup there is no `active`/`trialing` test subscription left for the throwaway customer.
- **AC-9:** The Link spec is **not** a required check. It runs locally by default; in `e2e-qa.yml` it exists only as a non-blocking `workflow_dispatch`, added after 3 green runs on the Mac.
- **AC-10:** The test card is typed only into Stripe’s fields and never appears in logs, annotations, traces exported to CI, or filenames; artifacts are screenshots only.
- **AC-UX-1…5:** N/A, no UI (recorded above).

## Data model & API

- **No migration.** No schema change.
- Uses existing `POST /api/billing/checkout`, Stripe webhooks, and billing read APIs.
- Shared prod/develop Supabase DB: only throwaway `qa-billing-link-*` rows; cleanup required.

## Costs

- Stripe test mode: $0.
- CI minutes: small if added to `e2e-qa.yml`; $0 incremental product cost.
- **Total expected: $0/month.**

## Edge cases

- Checkout “guacamole” Payment Element vs classic layout — Link control selectors differ (`linkOptIn` vs `#enableStripePass`).
- Link CAPTCHA / bot detection in headless Chromium → may force local-only or headed run.
- First-time Link enrolment vs returning user with OTP `000000`.
- Trial checkout (`payment_method_collection=if_required`) skips card/Link — out of scope; use `trial: false`.
- Webhook delay → poll with timeout like existing billing E2E.
- Vercel bypass header must **not** be sent to `checkout.stripe.com` (existing billing-stripe pattern: separate browser context without bypass).

## Preguntas — respondidas por el PO

> Answered by **PO (Cadenza), 2026-12-10**. Recorded as ADR-005..009 in `decisions.md`. None stays open for Gabriel; he still approves `spec.md` before code.

1. **CI vs local-only for Link?** — **Answered.**
   **PO answer:** Local only by default. The spec enters `e2e-qa.yml` only as a **non-blocking `workflow_dispatch`**, after **3 green runs on the Mac**. Never a required check.

2. **Pay-now (`trial: false`) vs trying Link during trial enrolment?** — **Answered.**
   **PO answer:** Pay-now only (`trial: false`).

3. **Enrol Link once in the test (save info) vs returning-user OTP `000000`?** — **Answered.**
   **PO answer:** Use whichever variant the spike shows is stable. Default: enrol once per run with test data and OTP `000000`. Document which variant was kept (`docs/QA.md`, As built).

4. **Raw test PAN inside Stripe iframe when Link enrolment needs a card?** — **Answered.**
   **PO answer:** The test card is typed only into Stripe’s fields and is never logged.

5. **Screenshots only (no MP4) for the product PR?** — **Answered.**
   **PO answer:** Screenshots only, no video.

**Extra AC (PO):** cleanup cancels the paid test subscription the test creates (AC-8).

## AC → test traceability

| AC | Test / check |
|----|----------------|
| AC-1 | `admin-portal/e2e/billing-stripe-link.spec.ts` — Link pay on `cs_test_` |
| AC-2 | Same — assert plan + `active` after webhook |
| AC-3 | `docs/QA.md` Link section + npm/playwright command |
| AC-4 | Session prefix / `sk_test_` guards in spec |
| AC-5 | `afterAll` cleanup + `qa:billing-cleanup` |
| AC-6 | Existing billing E2E unchanged / still green |
| AC-7 | Artifact secret scan (CI) + no `fill(secret)` for passwords |
| AC-8 | `afterAll` cancels the test subscription (Stripe test API) + assert no active sub left for the throwaway customer |
| AC-9 | `e2e-qa.yml` diff: `workflow_dispatch`-only job, `continue-on-error`, absent from required checks (KAN-67 list) |
| AC-10 | Code review + artifact scan: no PAN in logs/annotations/filenames; screenshots only |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-149
- **Notes / deltas from this spec:** …
