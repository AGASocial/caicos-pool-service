# Tasks: KAN-289

Jira: https://agasocial.atlassian.net/browse/KAN-289

## 1. Planning

- [x] 1.1 SDD + OpenSpec artifacts
- [ ] 1.2 Gabriel approves proposal/design and shared-DB SQL

## 2. Implementation (after approval)

- [ ] 2.1 Migration: `seed_visit_reasons_for_company` + `handle_new_user` (keep cant-service + email_confirmed_at)
- [ ] 2.2 Backfill empty catalogs — **Gabriel on shared DB**
- [ ] 2.3 Rollback SQL reviewed
- [ ] 2.4 `jobs/new` empty state + en/es keys; no new menu
- [ ] 2.5 Sync `docs/schema.sql`
- [ ] 2.6 Tests mapped to OpenSpec scenarios / SDD AC-1…AC-8
- [ ] 2.7 Screenshots 1280 / 375
- [ ] 2.8 PR → develop; archive OpenSpec after merge
