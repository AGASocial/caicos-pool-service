# KAN-289 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-289

## Planning

- [x] 1.1 SDD `specs/KAN-289-default-visit-reasons/{spec,plan,decisions,tasks}.md`
- [x] 1.2 OpenSpec change `openspec/changes/kan-289-default-visit-reasons/`
- [ ] 1.3 Gabriel approves spec + shared-DB SQL (seed/backfill)

## Implementation (after approval — not this branch)

- [ ] 2.1 Migration: `seed_visit_reasons_for_company` + patched `handle_new_user` (keep cant-service + email_confirmed_at) (AC-1, AC-3)
- [ ] 2.2 Backfill companies with zero visit reasons (AC-2) — **Gabriel runs / approves on shared DB**
- [ ] 2.3 Rollback SQL reviewed alongside forward migration
- [ ] 2.4 `jobs/new` empty state + en/es `visitKindsEmpty`; placeholder copy tweak if approved (AC-5, AC-UX-4/5)
- [ ] 2.5 Sync `docs/schema.sql` `handle_new_user` (AC docs)
- [ ] 2.6 Tests: signup/API reasons ≥ 7; dispatch create with `visit_kind_id`; empty UI (AC-1, AC-4, AC-5, AC-6)
- [ ] 2.7 Optional: visit-reasons cache TTL / bust after backfill (open question 4)
- [ ] 2.8 Screenshots 1280 / 375 of dispatch with populated select + empty state
- [ ] 2.9 As-built + PR → develop; OpenSpec archive after merge
