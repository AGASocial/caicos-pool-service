# KAN-32 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-32

> Status: **Approved — implementation done locally (uncommitted), flag off.** No migration and no Cloudflare or Vercel resource was created.

## Docs (this branch)

- [x] Spec drafted (`spec.md`: what already exists, Análisis UX previo, AC-1..10, AC-UX-1..5, data model, public cost comparison, credentials procedure, rollback, open questions with recommendations, AC → test traceability, empty As built)
- [x] Technical plan (`plan.md`: existing architecture, gap-fill + cron on Vercel, no new migration, do not apply the pg_cron file, risks, test plan, rollout)
- [x] Decision log (`decisions.md`: ADR-001..009, all Accepted)
- [x] Tasks linked to Jira (`tasks.md`)
- [ ] Spec approved by Gabriel (ADRs set to Accepted; answers still to be recorded in `spec.md`)
- [ ] Add KAN-32 row to `specs/README.md` when a docs PR merges (not edited in this draft)

## Implementation (only after approval)

- [x] Do **not** add or apply a migration. Do **not** apply `20261025182500_setup_photo_archive_cron.sql`
- [x] Do **not** create a Cloudflare account, bucket, or token, and do **not** set or print Vercel / Supabase secrets — leave a short checklist for Gabriel
- [x] Fix the archive pipeline (prefer `POST /api/cron/archive-photos` + Vercel cron): `storage_path`, verify-before-delete, `size_bytes`, batch cap, `PHOTO_ARCHIVE_ENABLED` default false, optional QA allowlist
- [x] Wire Photo history, job reports, `GET /api/photos/[id]` (`Cache-Control: no-store`), and the technician signed-URL helper so archived files open
- [x] History / image error + Retry; no new sidebar item or route; no change to `Navigation.tsx` beyond tests
- [x] Leave cleanup disabled; make any remaining cleanup path a no-op that never deletes hot files and never hard-deletes rows
- [x] Unit, component, `Navigation.test.tsx`, and i18n parity tests mapped to AC-1..10 and AC-UX-1..5
- [x] Run `web-design-guidelines` and `.cursor/skills/cadenza-ux` on any UI edits
- [x] `npm run lint`, `tsc`, `npm test`, `npm run build` in `admin-portal/`
- [ ] Playwright E2E `admin-portal/e2e/photo-archive.spec.ts` against Development (QA / `qa-billing` only; no customer files; no email; no real charges); screenshots at 375 and 1280; MP4 on `e2e-media` in the **product** PR — 5/5 pass locally (dev server + R2 stub, QA tenant); screenshots in `admin-portal/test-results/`; MP4 still to attach in the PR
- [ ] Product PR to `develop` with the flag off, then `develop` → `main`; confirm Vercel production READY and smoke checks
- [ ] After Gabriel pastes keys and explicitly enables the flag (QA allowlist first): run a small batch, confirm a QA archived photo opens, then consider the wider backfill
- [ ] Fill **As built** in `spec.md`, update status to Built, move Jira KAN-32 to Done

## Follow-ups owned by other tickets or later approvals (not this one)

- **Retention cleanup** after archive + viewing is proven, if Gabriel later wants it.
- **Avatars** (`assets`) and **voice notes** (`job-voice-notes`) if they ever need a cheaper tier.
- **KAN-157, 214, 215, 216:** separate tickets; untouched here.
