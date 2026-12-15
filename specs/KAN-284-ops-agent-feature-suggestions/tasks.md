# KAN-284 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-284

## Planning

- [x] 1.1 SDD `specs/KAN-284-ops-agent-feature-suggestions/{spec,plan,decisions,tasks}.md`
- [ ] 1.2 **Gabriel approves this spec** (Análisis UX previo, ADR-002 weekly digest, migration SQL)

## Implementation (after approval — not this branch)

- [ ] 2.1 Migration + rollback for `cadenza_feature_suggestions` (**REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**) — apply only after OK (AC-8)
- [ ] 2.2 Add `save_feature_suggestion` to `lib/ops-agent/tools.ts` + unit tests (AC-1, AC-3)
- [ ] 2.3 Update `buildOpsAgentInstructions` confirmation rules (AC-2, AC-UX-1)
- [ ] 2.4 Cron `GET /api/cron/feature-suggestions-digest` + `vercel.json` schedule; flag default off (AC-7, AC-UX-5)
- [ ] 2.5 Resend mailer for reviewers only; non-prod QA recipient guard; never customers (AC-7)
- [ ] 2.6 Confirm no `Navigation.tsx` / main-menu item (AC-UX-2)
- [ ] 2.7 Gateway-only path (no Groq) (AC-6)
- [ ] 2.8 RLS isolation tests / dual-QA E2E (AC-4, AC-5)
- [ ] 2.9 en/es confirmation + saved/error behavior (AC-UX-3, AC-UX-4)
- [ ] 2.10 As-built + PR links; Status → Built

## Explicitly out of this docs commit

- [ ] ~~Apply migration~~ — SQL only in `plan.md`
- [ ] ~~Turn on production digest flag~~ — Gabriel only
- [ ] ~~Admin list UI / status PATCH~~ — deferred (ADR-002 / ADR-004)
