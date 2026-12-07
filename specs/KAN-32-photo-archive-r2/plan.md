# KAN-32 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-32 |
| **Status** | Drafted — awaiting Gabriel's approval of `spec.md` |

Docs first. **No product code, no `supabase/` files, no Cloudflare resources, and no Vercel env changes from this docs branch.** Production and Development share one Supabase database. The archive columns are already applied; the pg_cron migration is not, and must stay unapplied.

## Architecture (already on `develop`)

1. **Upload (keep):** technician app writes to `storage.report-photos` at `{company_id}/{date}/{property_id}/{unique}.jpg` (or a video MIME type) and inserts `cadenza_report_photos` (`storage_path`, `storage_tier` default `hot`).
2. **Read, hot:** Photo history, job reports, and `signed-url-cache.ts` call `createSignedUrl(s)` on `report-photos` (1 hour). This breaks once the object has been removed after archive, unless those callers gain an archive path.
3. **Read, archive (partial):** `GET /api/photos/[id]` can already presign R2 when `storage_tier = 'archive'` and the four `R2_*` env vars are set, after a company check. Photo history does not use it; it renders a non-clickable "Archived" tile.
4. **Jobs in repo, not safe to enable:** `supabase/functions/archive-photos` and `cleanup-archived-photos` no-op without `R2_*`, but archive selects non-existent `file_path` / `service_job_id`, and cleanup hard-deletes (blocked by trigger) and will purge hot files if R2 is unset.

Live schema already includes `storage_tier`, `archive_key`, `archived_at`, `size_bytes`, `thumb_path` (remote version `20261025191232`). 3,867 active rows are hot; 0 are archived; 3,866 of the active rows are older than 30 days. `size_bytes` is null everywhere.

## Proposed work after approval (no new migration)

1. **Fix the archive pipeline** (in an admin-portal cron route, preferred) so it uses `storage_path` and `report_id`, verifies R2, then updates the row, then removes the Supabase object, fills `size_bytes`, skips `is_deleted`, and honours `PHOTO_ARCHIVE_ENABLED` plus a batch cap and optional company allowlist.
2. **Wire viewing:** Photo history, job reports, and the technician signed-URL helper must obtain a signed URL for archived rows (server-side helper shared with `GET /api/photos/[id]`, `Cache-Control: no-store`). Replace the dead "Archived" tile with an openable thumb plus an optional hint.
3. **Cleanup:** leave disabled. If the function remains in the repo, make the default path a no-op that never deletes hot objects and never hard-deletes rows. Do not schedule it.
4. **Cron:** add `POST /api/cron/archive-photos` authorized with the existing `CRON_SECRET`, plus a Vercel cron entry, matching `monday-digest` and the other `/api/cron/*` jobs. **Do not apply** `20261025182500_setup_photo_archive_cron.sql`. Optionally document in `DEPLOYMENT-GUIDE.md` that that file is superseded and must not be applied.
5. **Credentials:** document the env names. Gabriel creates the private bucket and pastes values in the Vercel (`cadenza.app`, Production and Preview) and, only if still needed, Supabase secrets UIs. The product PR does not set them. Flag starts `false`.
6. **Tests:** unit tests for copy-verify-cutover and isolation; component tests for history error/retry and archived thumbs; Navigation assertion; Playwright against Development with QA tenants. A test double for S3/R2 is enough until a QA bucket exists.
7. **Manual enablement (after merge, only with Gabriel):** paste keys, keep flag false, smoke `GET /api/photos/[id]` against a QA object uploaded to R2 by a dry-run, then allowlist + small batch, then consider a wider backfill.

## Schema changes (describe only — do not apply)

None required. Do not re-run `20261025182000_add_photo_archive_columns.sql`. Do not apply `20261025182500_setup_photo_archive_cron.sql` (it enables `pg_cron` and schedules both archive and cleanup against unset `current_setting` keys, on the shared database). If a future change is ever needed (it should not be for v1), write a new forward-only migration and wait for explicit approval before applying it on `ejhrfnauifgvopshnnuv`.

## Risks

| Risk | Mitigation |
|------|------------|
| First run moves ~3,866 real photos | Flag off by default; QA allowlist; batch cap; dry-run that writes no objects |
| Shared DB, no separate staging | Same flag + allowlist; never treat "preview" as a safe sandbox |
| Current function uses the wrong columns | Fix before any enablement |
| Cleanup deletes hot files or hard-deletes rows | Cleanup off; rewrite as a no-op unless explicitly enabled; soft-delete only |
| Photo history hides archived files | Sign and display them (AC-4) before a broad backfill |
| Secrets in logs or the repo | Never print; redacted logs; no values in fixtures |
| R2 Infrequent Access surprise bills | Standard class only (ADR-008) |
| Applying the cron migration accidentally | Explicit non-goal; Vercel cron instead |

## Test plan

- Unit: flag off, missing keys, verify-before-delete, failure leaves hot, batch cap, company isolation, cleanup no-op.
- Component: PhotoHistory empty / loading / error+Retry / archived openable thumb / unavailable tile.
- `Navigation.test.tsx`: no archive route.
- i18n parity for new strings.
- Playwright: `admin-portal/e2e/photo-archive.spec.ts` against Development, QA / `qa-billing` only, no customer files, no real charges, no email. Screenshots at 375 and 1280; MP4 on `e2e-media` in the later product PR.

## Rollout

- **Now (this docs branch):** spec, plan, decisions, tasks only. No app code, no `supabase/` files, no Cloudflare or Vercel changes, no PR to `develop`.
- **Gate:** Gabriel approves `spec.md` (including the open questions). ADRs move from Proposed to Accepted.
- **After approval:** product PR to `develop` with the flag **off**, then `develop` → `main`. Gabriel pastes keys himself. Enablement (allowlist, then broader backfill) is a separate, explicit step. Confirm Vercel production READY and smoke `/login` plus `/api/billing/plans`. Fill As built and move Jira to Done only after the agreed enablement (or, if Gabriel prefers, after the flagged-off code ships and enablement is a follow-up comment — confirm at approval time).
