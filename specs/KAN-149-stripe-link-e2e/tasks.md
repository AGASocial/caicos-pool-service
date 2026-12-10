# KAN-149 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-149

> Status: **PO-reviewed — pending Gabriel's approval for code.** No code, no migration, no Stripe/Vercel changes on this docs branch.

## Docs (this branch)

- [x] Inventory: checkout, `billing-stripe` Link opt-out, trial E2E, CI workflow, safety gates
- [x] Spec (`spec.md`: inventory, Análisis UX previo N/A, scope, AC-1..7, questions)
- [x] Plan (`plan.md`), decisions (`decisions.md` ADR-001..004 Proposed), tasks (`tasks.md`)
- [x] PO answers recorded (questions 1–5; ADR-005..009), AC-8..10 added
- [ ] **Gabriel approves `spec.md`** (final go for code)

## Implementation (only after approval)

- [ ] Spike Link selectors on current Stripe Checkout layout (test mode); pick the stable variant (default enrol-once + OTP `000000`)
- [ ] Add `billing-stripe-link.spec.ts` (throwaway tenant, `trial: false`, `cs_test_` gate, Link pay, assert `active`)
- [ ] Cleanup hooks: cancel the paid test subscription (AC-8), then delete tenant + Stripe test customer; no shared-QA-company pollution
- [ ] Document in `docs/QA.md` (OTP `000000`, local command, variant kept, CI caveats)
- [ ] Screenshots for PR; no video
- [ ] Test card typed only into Stripe fields, never logged (AC-10)
- [ ] After 3 green runs on the Mac: add non-blocking `workflow_dispatch` job to `e2e-qa.yml` (never a required check)
- [ ] Product PR → `develop`; fill As built; set status Built
