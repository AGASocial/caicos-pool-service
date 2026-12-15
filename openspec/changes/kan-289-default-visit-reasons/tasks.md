# Tasks: KAN-289

Jira: https://agasocial.atlassian.net/browse/KAN-289

## 1. Planning

- [x] 1.1 SDD + OpenSpec artifacts
- [x] 1.2 Gabriel approves — code-only (no shared-DB migration in this approval)

## 2. Implementation

- [x] 2.1 Code-only `ensureDefaultVisitReasons` on visit-reasons + form-data (migration deferred)
- [x] 2.2 Backfill via app ensure on empty catalog (no SQL script)
- [x] 2.3 Migration SQL + rollback left in `specs/.../plan.md` — not applied
- [x] 2.4 `jobs/new` empty state + en/es keys; no new menu
- [x] 2.5 `docs/schema.sql` unchanged (trigger not restored in this PR)
- [x] 2.6 Unit tests for ensure + i18n + GET route
- [ ] 2.7 Screenshots 1280 / 375
- [ ] 2.8 PR → develop; archive OpenSpec after merge
