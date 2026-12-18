# Tasks: KAN-293 error monitoring

Jira: https://agasocial.atlassian.net/browse/KAN-293

SDD mirror: `specs/KAN-293-error-monitoring/tasks.md`.

## 1. Planning

- [x] 1.1 SDD package under `specs/KAN-293-error-monitoring/`
- [x] 1.2 This OpenSpec change (proposal, design, specs, tasks)
- [x] 1.3 Runbook draft `docs/runbooks/incident-response.md`
- [ ] 1.4 Gabriel approves SDD + shared-DB SQL

## 2. Gabriel manual (production settings — not agents)

- [ ] 2.1 Create free Sentry org/projects with byagasocial@gmail.com
- [ ] 2.2 Set `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, org/project on Vercel (never paste into chat)
- [ ] 2.3 Set Expo/EAS Sentry secrets
- [ ] 2.4 Email alert rules: new issue, regression, spike, weekly digest
- [ ] 2.5 Approve+apply `cadenza_system_status` SQL on shared DB
- [ ] 2.6 Optional: UptimeRobot → `/api/health`

## 3. Implementation (after approval)

- [x] 3.1 Admin Sentry SDK + instrumentation + source maps (AC-1) — test: integration/checklist
- [x] 3.2 Scrubber + user context tests (AC-2, AC-3) — test: unit
- [x] 3.3 Mobile Sentry + EAS maps (AC-1)
- [x] 3.4 Critical-path logger helper (AC-6) — test: mock capture on Stripe webhook path
- [x] 3.5 Admin error boundaries + i18n (AC-4, AC-UX) — screenshots 1280/375
- [x] 3.6 Mobile ErrorBoundary (AC-5)
- [x] 3.7 system_status migration file only (AC-11) — NOT applied; awaits Gabriel (G.5 / 2.5)
- [x] 3.8 Banner UI admin+mobile + a11y (AC-7…10, AC-UX) — screenshots
- [x] 3.9 CLI activate/deactivate script (ADR-004)
- [x] 3.10 `GET /api/health` (AC-12) — route test
- [x] 3.11 Confirm no new menu item (AC-13); runbook + alerts (AC-14, AC-15)
- [x] 3.12 As-built + PR to develop; archive OpenSpec after merge
