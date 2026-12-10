# KAN-149 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-149 |
| **Status** | PO-reviewed — pending Gabriel's approval for code |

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
| CI | Only after 3 green Mac runs: a **non-blocking `workflow_dispatch`** job in `e2e-qa.yml` (`continue-on-error`). Never a required check, never in the blocking run (PO, ADR-005) |
| Email / external | Stripe test mode only |

## Sequencing (after Gabriel approves `spec.md`)

1. Spike locally: open Checkout with `trial: false`, map Link selectors on current Checkout layout (classic vs Payment Element).
2. Implement Link pay helper (separate from `payOnStripeCheckout` that unchecks Link).
3. Assert plan + `active`; cleanup **cancels the paid test subscription** (AC-8), then deletes tenant + Stripe test customer.
4. Spike picks the stable Link variant (default: enrol once per run, OTP `000000`); document the one kept in `docs/QA.md`.
5. Document limitations; screenshots only to PR (no video).
6. After 3 green runs on the Mac, add the non-blocking `workflow_dispatch` job (ADR-005).

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Link blocked in headless CI | Local-first; CI only as non-blocking `workflow_dispatch` |
| Orphaned paid test subscription | Cleanup cancels it, also on failure (AC-8) |
| Test card leaks into logs | Typed only into Stripe fields; never logged (AC-10) |
| Accidental live mode | `cs_test_` / `sk_test_` hard abort |
| Polluting shared QA company | Throwaway `qa-billing-link-*` only |
| Breaking card E2E | Leave Link unchecked in `billing-stripe` |
| Secrets in artifacts | Existing evaluate/mask + CI secret scan |

## Test plan

- Unit: none required (no product code).
- E2E: Link checkout → active subscription (Development / preview, test mode).
- Manual / ops: optional one-time Stripe Dashboard confirmation that test Link OTP still works.

## Rollout

- Docs branch → Gabriel approves `spec.md` (questions already answered by the PO) → product PR with E2E only → `develop`.
- No production env vars. No migration. Stripe Dashboard unchanged.
