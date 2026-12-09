# KAN-149 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-149 |
| **Status** | Proposed |

Docs first. **No product code, no migration, no Vercel / Supabase / Stripe Dashboard changes from this docs branch.**

## Approach

Add a focused Playwright E2E that exercises **Stripe Link** on hosted Checkout in **test mode**, then asserts subscription activation. Reuse throwaway-tenant + cleanup patterns from `billing-stripe.spec.ts`; do **not** modify that file’s Link opt-out (card path stays stable).

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| API / cron | None (existing checkout + webhooks) |
| Admin UI | None |
| Mobile | None |
| E2E | New `admin-portal/e2e/billing-stripe-link.spec.ts` (name TBD) |
| Docs | `docs/QA.md` — Link test OTP, run command, CI limitations |
| CI | Optional: add file to `e2e-qa.yml` Playwright invocation **after** local green + Gabriel OK |
| Email / external | Stripe test mode only |

## Sequencing (after Gabriel approves `spec.md`)

1. Spike locally: open Checkout with `trial: false`, map Link selectors on current Checkout layout (classic vs Payment Element).
2. Implement Link pay helper (separate from `payOnStripeCheckout` that unchecks Link).
3. Assert plan + `active`; cleanup.
4. Document limitations; screenshots to PR (no MP4 by default).
5. Decide CI inclusion (question 1).

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Link blocked in headless CI | Local-first; skip/dispatch in CI if flaky |
| Accidental live mode | `cs_test_` / `sk_test_` hard abort |
| Polluting shared QA company | Throwaway `qa-billing-link-*` only |
| Breaking card E2E | Leave Link unchecked in `billing-stripe` |
| Secrets in artifacts | Existing evaluate/mask + CI secret scan |

## Test plan

- Unit: none required (no product code).
- E2E: Link checkout → active subscription (Development / preview, test mode).
- Manual / ops: optional one-time Stripe Dashboard confirmation that test Link OTP still works.

## Rollout

- Docs branch → Gabriel approves questions → product PR with E2E only → `develop`.
- No production env vars. No migration. Stripe Dashboard unchanged.
