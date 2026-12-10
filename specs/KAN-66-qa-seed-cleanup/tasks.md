# KAN-66 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-66

> Status: **PO-reviewed — pending Gabriel's approval for code.** Docs-only on this branch. **No migrations.**

## Docs (this branch)

- [x] Inventory `scripts/qa-seed-cleanup.ts`, npm scripts, CI usage, gaps (storage, guard)
- [x] Spec / plan / decisions / tasks
- [x] PO answers recorded (questions 1–5; ADR-006..010), AC-7..10 added
- [ ] **Gabriel approves `spec.md`** (final go for code)

## Implementation (only after approval)

- [ ] Scope helpers + abort on mismatched `company_id`
- [ ] Storage cleanup for QA `report-photos` objects, paths only from QA `cadenza_report_photos` rows; log paths before deleting; add `--dry-run`
- [ ] Confirm primary QA users + company are never deleted
- [ ] Static/unit guard test: every mutation via `assertQaCompanyId` / `scopedToQa` (no live canary)
- [ ] Local `--confirm-shared-db` when `CI` is unset
- [ ] Update `docs/QA.md`
- [ ] Verify `e2e-qa.yml` seed/cleanup still green
- [ ] PR shows the cleanup `--dry-run` path listing before the real delete (AC-7)
- [ ] PR confirms seed recreates the qa-admin Pro subscription (AC-8)
- [ ] Document accepted parallel-run risk; no lock/lease table (AC-10)
- [ ] PR → `develop`; fill As built; set Built
