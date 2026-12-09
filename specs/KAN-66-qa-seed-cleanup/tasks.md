# KAN-66 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-66

> Status: **Proposed — awaiting Gabriel's approval.** Docs-only on this branch. **No migrations.**

## Docs (this branch)

- [x] Inventory `scripts/qa-seed-cleanup.ts`, npm scripts, CI usage, gaps (storage, guard)
- [x] Spec / plan / decisions / tasks
- [ ] **Gabriel approves `spec.md`** (questions 1–5)

## Implementation (only after approval)

- [ ] Scope helpers + abort on mismatched `company_id`
- [ ] Storage cleanup for QA `report-photos` objects linked to QA rows
- [ ] Confirm primary QA users + company are never deleted
- [ ] Guard test / `qa:guard` (+ local `--confirm-shared-db`)
- [ ] Update `docs/QA.md`
- [ ] Verify `e2e-qa.yml` seed/cleanup still green
- [ ] PR → `develop`; fill As built; set Built
