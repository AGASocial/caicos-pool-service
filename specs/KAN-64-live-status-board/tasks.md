# KAN-64 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-64

> Status: **Drafted — awaiting Gabriel's approval.** No product code or migration is added or applied from this docs branch. The live-status schema is already on the shared database.

## Docs (this branch)

- [x] Spec drafted (`spec.md`: what already exists, Análisis UX previo, AC-1..10, AC-UX-1..5, data model, open questions with recommendations, AC → test traceability, empty As built)
- [x] Technical plan (`plan.md`: existing architecture, gap-fill only, no new migration, risks, test plan, rollout)
- [x] Decision log (`decisions.md`: ADR-001..008, all Proposed)
- [x] Tasks linked to Jira (`tasks.md`)
- [ ] Spec approved by Gabriel (record answers in `spec.md`; set ADRs to Accepted)
- [ ] Add KAN-64 row to `specs/README.md` when a docs PR merges (not edited in this draft)

## Implementation (only after approval)

- [ ] Do **not** add or apply a migration. Optionally add `supabase/migrations/rollback/20261029200000_live_status_board_rollback.sql` as documentation only
- [ ] Gap-fill `LiveStatusBoard`: status-label fallbacks, cancelled badge, error + retry (no fail-open), i18n leftovers, `min-h-11` accessible filters, tightened description copy
- [ ] Do not change `Navigation.tsx`. Do not add a sidebar item or a new route. Do not change `TechnicianMap` / KAN-162 / KAN-210
- [ ] Unit, component, `Navigation.test.tsx`, plan-features, and i18n parity tests mapped to AC-1..10 and AC-UX-1..5
- [ ] Run `web-design-guidelines` and `.cursor/skills/cadenza-ux` on any UI edits
- [ ] `npm run lint`, `tsc`, `npm test`, `npm run build` in `admin-portal/`
- [ ] Playwright E2E `admin-portal/e2e/live-status-board.spec.ts` against Development (QA / `qa-billing` only; no customer email; no real charges); screenshots at 375 and 1280; MP4 on `e2e-media` in the **product** PR
- [ ] Product PR to `develop`, then `develop` → `main`; confirm Vercel production READY and smoke checks
- [ ] Fill **As built** in `spec.md`, update status to Built, move Jira KAN-64 to Done

## Follow-ups owned by other tickets (not this one)

- **KAN-213:** Hoy layout rewrite (pending and incident cards). The board stays the live-status region; no second page.
- **KAN-162:** MapLibre → Mapbox on the Hoy technician map.
- **KAN-210:** map of all properties and stop reassignment.
- **KAN-209:** customer service SMS (flag off by default if it ever messages customers).
- **KAN-157, 214, 215, 216:** separate tickets; untouched here.
