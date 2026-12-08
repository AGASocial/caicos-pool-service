# KAN-162 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-162

> Status: **Drafted — awaiting Gabriel's approval.** No code, no migration, no Mapbox account or token, no Vercel env changes.

## Docs (this branch)

- [x] Read the Jira ticket and its Definition of done
- [x] Inventory map usage: Hoy `TechnicianMap` (MapLibre + OpenFreeMap default, Mapbox when `NEXT_PUBLIC_MAPBOX_TOKEN` is `pk.`), routes Map tab (KAN-210, not built), technician app (no map SDK)
- [x] Vercel env **names**: no map-related env var
- [x] Volume estimate: Vercel Web Analytics not enabled; Supabase aggregate counts (office users, non-QA companies)
- [x] Spec drafted (`spec.md`: inventory, Análisis UX previo with AC-UX-1..5, problem, scope, requirements, AC-1..9, configuration, costs, token steps, rollback, edge cases, questions 1..8 with recommendations, AC → test traceability, empty As built)
- [x] Technical plan (`plan.md`)
- [x] Decision log (`decisions.md`: ADR-001..006, Proposed)
- [x] Tasks linked to KAN-162 (`tasks.md`)
- [x] Spec approved by Gabriel (answers to questions 1..8; ADRs → Accepted)

## Implementation (only after approval)

- [x] Runtime fallback: Mapbox `onError` / load timeout → MapLibre canvas, markers kept; `data-provider` reflects the shown provider
- [x] Unit tests: provider resolver, fallback helper
- [x] Component test: Mapbox error → MapLibre with markers
- [x] Playwright `e2e/tech-map.spec.ts`: (a) no token → maplibre; (b) token + stubbed Mapbox → mapbox with dots/pins and realtime move; (c) stubbed 401/403 → fallback; (d) 375 px no overflow; screenshots 1280/375; MP4 on `e2e-media`
- [x] Update `docs/DEMO.md` (token steps, names only; fallback)
- [x] `npm run lint`, `tsc --noEmit`, Jest, `npm run build` in `admin-portal/`
- [x] Product PR → `develop`
- [x] Release `develop` → `main` **only with Gabriel's OK**
- [x] Gabriel: set `NEXT_PUBLIC_MAPBOX_TOKEN` in Vercel Production (default public token, no URL restriction, see As built); production build verified on Mapbox
- [x] Fill **As built**; add KAN-162 row to `specs/README.md`; move Jira KAN-162 to Done

## Follow-ups owned by other tickets or later approvals (not this one)

- Routes Map tab (KAN-210): reuse the same provider switch.
- Visible error + Retry when the locations/jobs queries fail (today console-only).
