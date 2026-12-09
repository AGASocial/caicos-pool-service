# KAN-149 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-149

> Status: **Proposed — awaiting Gabriel's approval.** No code, no migration, no Stripe/Vercel changes on this docs branch.

## Docs (this branch)

- [x] Inventory: checkout, `billing-stripe` Link opt-out, trial E2E, CI workflow, safety gates
- [x] Spec (`spec.md`: inventory, Análisis UX previo N/A, scope, AC-1..7, questions)
- [x] Plan (`plan.md`), decisions (`decisions.md` ADR-001..004 Proposed), tasks (`tasks.md`)
- [ ] **Gabriel approves `spec.md`** (questions 1–5)

## Implementation (only after approval)

- [ ] Spike Link selectors on current Stripe Checkout layout (test mode)
- [ ] Add `billing-stripe-link.spec.ts` (throwaway tenant, `trial: false`, `cs_test_` gate, Link pay, assert `active`)
- [ ] Cleanup hooks + ensure no shared-QA-company pollution
- [ ] Document in `docs/QA.md` (OTP `000000`, local command, CI caveats)
- [ ] Screenshots for PR; no MP4 unless Gabriel asks
- [ ] Optionally add to `e2e-qa.yml` after local stability + Gabriel OK
- [ ] Product PR → `develop`; fill As built; set status Built
