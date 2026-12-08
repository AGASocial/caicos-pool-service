# QA Sim Pools — billing test path

How billing actually works in `admin-portal` for this simulated company. **Stripe test mode only** — never production / live keys.

Seeded baseline: owner **QA Sim Owner** on **Standard** (`plan_necessary_month`) with fake provider ids `sub_qa_sim_pools` / `cus_qa_sim_pools` and `quantity: 5`. That is enough for feature gating. Real Checkout / Customer Portal / card flows need Stripe **test** keys on the environment you hit.

Default locale in the app is `es`; use `/en/...` for English labels below.

---

## 0. Environment, URL, login, settings (read first)

| | |
|--|--|
| **Environment** | Vercel **Preview** for branch `develop` (Stripe **test** keys; its own `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` / `NEXT_PUBLIC_APP_URL`). Never Production, never live keys. |
| **URL** | `https://admin-test.cadenzaops.com` (alias of the develop Preview). Fallback alias: `https://cadenzaapp-git-develop-agasocial.vercel.app`. Use `/en/...` for English. |
| **Log in as** | **QA Sim Owner** (owner of *QA Sim Pools*). Email/password: `QA_SIM_OWNER_EMAIL` / `QA_SIM_OWNER_PASSWORD` in `~/.cadenza-sim/qa-sim.env` on the Mac mini (never in the repo). |
| **Setting needed (blocker)** | Both aliases sit behind **Vercel Deployment Protection (SSO)** — an anonymous browser is 302-redirected to `vercel.com/sso-api`. Gabriel must either (a) sign Cadenza's browser into the AGASocial Vercel team, or (b) generate a Vercel *Shareable Link* / *Protection Bypass for Automation* for the develop preview (see KAN-69). I did not change protection or any Vercel env var. |
| **Webhook caveat** | Stripe test webhooks are delivered to a shared host; the same SSO wall likely blocks Preview from receiving them, so after Checkout the DB may not update (the plan stays Free). Check Stripe test Dashboard → Webhooks → Attempts. Report it rather than working around it. |
| **Before the first Checkout** | The seed gives the owner a *fake* Standard sub, which makes `/api/billing/checkout` reject. Run on the Mac mini: `npm run sim:seed -- --billing-free` (cancels only `sub_qa_sim_pools`; the owner is back on Free). To restore the fake plan afterwards: `npm run sim:seed`. |
| **Parallel work** | KAN-272 (30-day trial) runs in another worktree. Do not run billing E2E / Checkout against the same Stripe test webhook at the same time as it. |
| **Card** | `4242 4242 4242 4242`, any future expiry, any CVC, any ZIP. Decline test: `4000 0000 0000 0341`. |

---

## 1. Company subscription (Cadenza → office)

### Checkout (Free → paid)

| | |
|--|--|
| **UI** | `/{locale}/onboarding` → plan picker → **Subscribe** → Stripe Hosted Checkout → success `/{locale}/onboarding/success?session_id=…` or `/{locale}/billing?session_id=…` |
| **API** | `POST /api/billing/checkout` (`admin-portal/src/app/api/billing/checkout/route.ts`) |
| **Lib** | `StripeAdapter.createCheckoutSession`, `getStripeLookupKey`, `BillingService` webhook upsert |
| **Note** | Checkout **rejects** if a non-free subscription already exists. For a real card test on QA Sim, either start from Free (no active paid row) or cancel/remove the seeded fake sub first in the DB for this owner only. |

**Env var names (values never committed):**  
`NEXT_PUBLIC_PAYMENT_GATEWAY`, `STRIPE_SECRET_KEY`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_APP_URL`, optional `STRIPE_LOOKUP_KEY_plan_necessary_month` / `STRIPE_LOOKUP_KEY_plan_pro_month`.

### Plan upgrade / downgrade

| | |
|--|--|
| **UI** | `/{locale}/billing` → **Change Plan** → `/{locale}/billing/plans` → set **Number of technicians** → **Subscribe** |
| **API** | Existing paid: `PATCH /api/billing/subscriptions`. Free with card on file: `POST /api/billing/subscriptions`. |
| **Lib** | `BillingService.updateSubscription` (`src/lib/billing/billing.service.ts`) |
| **Gotcha** | Plans page does **not** open Checkout. Without a saved payment method it toasts **Please add a payment method before subscribing…** and sends you back to billing. |

Plan ids: `plan_free`, `plan_necessary_month` (Standard), `plan_pro_month` (Pro). Stripe lookup keys in `src/lib/billing/stripe-lookup-keys.ts`.

### Customer portal (payment methods / Stripe-side cancel)

| | |
|--|--|
| **UI** | `/{locale}/billing` → **Manage Payment Methods** (or **Update payment method** on past-due banner) → Stripe Customer Portal → return `/{locale}/billing` |
| **API** | `POST /api/billing/portal` |

### Seats

| | |
|--|--|
| **UI** | Quantity on `/{locale}/billing/plans`; billed seat count on billing; team activate can auto-bump |
| **API** | `GET /api/billing/seats`; quantity on checkout / PATCH; team activate via `PATCH /api/team/:id` |
| **Rules** | Free hard-cap **3** technicians. Paid: seats = Stripe `quantity` (unlimited plan max). |

### Company invoices (SaaS — Cadenza billing the office)

| | |
|--|--|
| **UI** | `/{locale}/billing` → **Billing History** / invoice links |
| **API** | `GET /api/billing/invoices` |
| **Not** | Pool-customer invoicing |

### Related API surface

`POST/GET/PATCH/DELETE /api/billing/subscriptions`, `POST /api/billing/subscriptions/free`, `GET /api/billing/plans`, `GET /api/billing/plan-features`, `GET/POST /api/billing/payment-methods`, `GET /api/billing/access-mode`, webhook `POST /api/webhooks/stripe`.

---

## 2. Client invoicing / Stripe Connect

**Does not exist** in this codebase. No Stripe Connect, no customer-facing invoices, no payouts to pool companies.  
“Billing exceptions” in the admin UI are **ops/pricing** exceptions (unpriced jobs), not Connect.

---

## 3. Browser steps (office agent, test card)

Log in as **QA Sim Owner** (`QA_SIM_OWNER_EMAIL` / password from `~/.cadenza-sim/qa-sim.env`) at `QA_SIM_PORTAL_URL` (placeholder `https://admin-test.cadenzaops.com`) or local `http://localhost:3000`.

Card: `4242 4242 4242 4242`, any future expiry, any CVC, any ZIP. Declines: use Stripe’s documented decline test numbers only in test mode.

### A. Prefer Checkout (matches e2e)

1. On the Mac mini run `npm run sim:seed -- --billing-free` so the owner is on Free (the seeded fake Standard sub blocks Checkout).
2. Open `/en/onboarding`.
3. Set **Number of technicians** (≥ 2), choose **Standard** or **Pro**, click **Subscribe**.
4. On Stripe Checkout enter `4242…`, submit.
5. Land on success URL with `session_id=cs_test_…`.
6. Open **Billing** → expect **Current Plan** Standard/Pro, status **Active**, seat count.

### B. From dashboard (Elements + plans)

1. `/en/billing` → **Upgrade to Premium** / **Change Plan** → `/en/billing/plans`.
2. If no card: add payment method with 4242 on billing, then return.
3. Set technician quantity → **Subscribe**.
4. Expect toast **Subscription created successfully** / **Subscription updated successfully**.

### C. Upgrade / downgrade / portal / cancel

1. Billing → **Change Plan** → other plan → **Subscribe**.
2. **Manage Payment Methods** → Stripe portal.
3. **Cancel Subscription** → confirm (cancel at period end) / **Resume Subscription** if scheduled.

### D. Seats via team

1. Invite/activate a technician beyond current quantity on a paid plan → seat bump (proration notice).
2. On Free, 4th tech should hit the plan limit message.

---

## 4. Webhooks vs Preview

Required Stripe events (see `docs/DEPLOYMENT-GUIDE.md`):  
`checkout.session.completed`, `customer.subscription.created|updated|deleted|trial_will_end`, `invoice.paid`, `invoice.payment_failed`, `payment_method.attached|detached`, `customer.created|updated`.

**Preview deployments generally do not receive Stripe webhooks.** CI/docs note webhooks target shared hosts (`admin.cadenzaops.com` / `admin-test.cadenzaops.com`) that write the **same** Supabase DB. After paying on a preview:

1. Confirm Checkout session id is `cs_test_…` (never live).
2. Wait for the shared webhook receiver to upsert `cadenza_billing_subscriptions` + `cadenza_companies.subscription_tier`.
3. If the UI still shows Free: check Stripe Dashboard → Developers → Webhooks → Attempts on the test endpoint; do **not** point live webhooks at this tenant.
4. Locally, use Stripe CLI forwarding to `localhost:3000/api/webhooks/stripe` when developing.

---

## 5. What the seed already did

| Field | Value |
|-------|--------|
| Company | `QA Sim Pools` / `5a700000-a700-4000-8000-0000000000a1` |
| Plan | `plan_necessary_month` (Standard), `quantity` 5 |
| Provider | `stripe` with clearly fake `sub_qa_sim_pools` / `cus_qa_sim_pools` |
| Tier column | `subscription_tier = standard` |

This unlocks paid features for Maestro / portal browsing **without** a real Stripe subscription. For a real test-mode Checkout against this company, remove or cancel that fake row first so checkout is allowed.
