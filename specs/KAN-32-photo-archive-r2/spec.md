# KAN-32 — Photo archive on Cloudflare R2

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-32 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | Photo history on the property page (already on `develop`); technician report upload into the `report-photos` bucket; [KAN-165](https://agasocial.atlassian.net/browse/KAN-165) voice notes and profile avatars are **out of scope** |
| **Status** | Built — flag off; awaiting Gabriel's R2 keys and enablement |
| **PR** | [#105](https://github.com/AGASocial/caicos-pool-service/pull/105) → `develop`; [#106](https://github.com/AGASocial/caicos-pool-service/pull/106) → `main` |

> Privacy: no customer or staff data in this file. Details in Jira.
>
> This spec uses generic language only ("the office", "the technician", "QA Property A"). Fixtures for a later implementation pass use QA / `qa-billing` tenant names, never real customer or staff data.

The original idea was postponed because there was no Cloudflare account yet. Archive code already landed in merged PR #16, **disabled** until R2 environment variables are set. This SDD formalizes that idea under current product rules, records **what already exists** (including bugs that must be fixed before anything is turned on), and asks Gabriel to approve the remaining product choices. Approving this spec is not approval to create a Cloudflare account, paste keys, apply a migration, or turn the job on — those stay manual, gated steps after the product PR.

This docs branch adds no application code, no `supabase/` files, and creates nothing in Cloudflare or Vercel.

## What already exists on `develop` and on the shared database

Production and Development share one Supabase project (`ejhrfnauifgvopshnnuv`). Figures below are aggregates only, queried 7 Dec 2026.

### How photos are stored today

| Piece | Today |
|-------|-------|
| **Hot storage** | Private Supabase Storage bucket `report-photos` (not public). 20 MB limit. MIME types: `image/jpeg`, `image/png`, `image/webp`, plus videos `video/mp4`, `video/quicktime`, `video/x-msvideo`, `video/webm`, `video/3gpp`. |
| **Object path** | `{company_id}/{yyyy-mm-dd}/{property_id}/{timestamp}-{random}.jpg`. RLS on `storage.objects` allows INSERT / SELECT / DELETE only when the first path segment equals the caller's `company_id`. |
| **Metadata** | `cadenza_report_photos`: `id`, `report_id`, `company_id`, `storage_path` (not `file_path`), `caption`, `photo_type`, `created_at`, `is_deleted`. Archive columns already applied (remote migration `20261025191232` / local file `20261025182000_add_photo_archive_columns.sql`): `storage_tier` (`hot` \| `archive`, default `hot`), `archive_key`, `archived_at`, `size_bytes`, `thumb_path`. Indexes `idx_report_photos_hot_old` and `idx_report_photos_archive_old` exist. `size_bytes` is unused (every row is null). |
| **Soft delete** | Trigger `cadenza_prevent_hard_delete` blocks `DELETE` on `cadenza_report_photos`. Rows must be updated to `is_deleted = true`. |
| **Technician upload** | Job detail and "can't service" write JPEG (or video) straight to `report-photos` with the user JWT, then insert the metadata row. Signed URLs come from `technician-app/lib/signed-url-cache.ts` against the same bucket, 1 hour TTL. |
| **Office view** | Property page card **Photo history / Historial de fotos** (`PhotoHistory`, `/properties/[id]`, no extra sidebar item). `GET /api/properties/[id]/photo-history` signs **hot** paths only. Archived rows are returned with `url: null` and render as a static "Archived / Archivada" tile — they are **not** opened. Job reports (`service-report.ts`) also sign only `storage_path` in `report-photos`. |
| **Archive URL API** | `GET /api/photos/[id]` already issues a 1-hour signed URL for hot (`createSignedUrl` on `report-photos`) or archive (`GetObject` presign on R2), after a JWT + `company_id` check. Photo history does not call this route yet. |
| **Other buckets (out of scope)** | `assets` (profile avatars, 5 MB, private) and `job-voice-notes` (voice notes, 5 MB, private). This ticket does not move them. |
| **Live counts** | 3,913 metadata rows; 46 soft-deleted; **3,867 active hot**; **0 archived**. Of the active hot rows, **3,866 are already older than 30 days**. A first archive run with a 30-day hot window would try to move almost the entire library. |

### Archive jobs already in the repo (not safe to enable yet)

| Piece | Today |
|-------|-------|
| **`supabase/functions/archive-photos`** | Nightly move of hot photos older than `features.photo_hot_storage_days` (default 30) to R2. **No-ops if any of `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME` is missing.** Selects **`file_path` and `service_job_id`**, which are **not columns** on `cadenza_report_photos`. It would fail (or archive nothing) if turned on as written. After a successful PutObject it sets `storage_tier = 'archive'` and then removes the Supabase object, but it does not verify a GetObject / HeadObject first. |
| **`supabase/functions/cleanup-archived-photos`** | Deletes rows older than `features.photo_retention_days`. If R2 is configured it only targets `storage_tier = 'archive'`. **If R2 is not configured, it deletes all photos beyond retention from Supabase Storage.** It uses a hard `.delete()`, which the prevent-hard-delete trigger will reject. |
| **Cron migration** | `supabase/migrations/20261025182500_setup_photo_archive_cron.sql` is **on `develop` but has not been applied**. `pg_cron` / `cron.job` are not available on the shared project (query against `cron.job` returns `42P01`). The SQL also depends on `current_setting('app.supabase_url')` and `app.cron_secret`, which are only mentioned as comments. Other Cadenza jobs already use **Vercel cron** (`/api/cron/...`) instead. **Do not apply this migration.** |
| **Plan features (live)** | Free (`plan_free`): retention 30, hot 30, `photo_archive_provider` null. Standard (`plan_necessary_month`): retention 365, hot 30, provider `r2`. Pro (`plan_pro_month`): retention 2555 (~7 years), hot 30, provider `r2`. Defaults in `plan-limits.ts` if a key is missing: 30 / 30 / null. Several inactive plan rows (`plan_necessary_year`, `plan_premium_*`) still have incomplete feature JSON; ignore them for this ticket. |
| **Docs** | `docs/DEPLOYMENT-GUIDE.md` still describes creating the bucket `cadenza-photos-archive` and pasting the four R2 variables into Vercel and Supabase secrets. Treat that as a manual checklist, not as something this pass runs. |

## Análisis UX previo

### Usuario y momento

The **office** (owner, admin, operations) opens a property and scrolls **Photo history** — or opens a completed job report — to see visit photos, including visits from months or years ago. The technician may reopen an older job and expect the photos they already uploaded to still appear. Nobody should have to know whether a file lives in Supabase or in R2. There is no new "Archive" screen and no new sidebar item.

### Job story

When I am reviewing a property or an old visit, I want every visit photo to open the same way it does today, so that moving older files to cheaper storage does not hide or break the history I already rely on.

### Flujo

1. The technician uploads a photo or short video as they do today, into `report-photos` under `{company_id}/...`. The row is `storage_tier = 'hot'`.
2. After the plan's hot window (`photo_hot_storage_days`, default 30) a flagged, authenticated cron copies the object to a private R2 bucket, verifies it, updates `storage_tier`, `archive_key`, `archived_at`, and `size_bytes`, and only then deletes the Supabase object.
3. The office opens Photo history or the job report. Hot files keep using a Supabase signed URL. Archived files are fetched through `GET /api/photos/[id]` (or the history/report APIs sign them on the server) and open in the same thumbnail / lightbox. A small "Archived / Archivada" hint is optional; the image itself must still be visible.
4. A company on a plan with a finite `photo_retention_days` may, **only after archive + viewing is proven and only if Gabriel enables cleanup**, have very old archived objects removed and the row soft-deleted. Until then, nothing is purged.
5. If R2 or the signing route fails, the tile shows an error and Retry, not an empty hole and not a dead "Archived" placeholder that cannot be opened.

### Dónde vive en la navegación

- **No new sidebar item and no new route.** Photo history already lives on the property page (`/properties/[id]`), which is under the existing **Properties / Propiedades** item. Job photos already live on the job report. This ticket must not add "Archivo" / "Photo archive" to the menu and must not create `/photos` or `/archive`.
- Technician actions stay on the existing job detail. No new technician-app tab.
- Billing plan copy may mention retention if it already does; this ticket does not add a billing page.

### Wireframe (texto)

Office, property page, 1280 px (photo history card only):

```
Property: QA Property A
─────────────────────────────────────────────────────────────
Photo history

  2026-11-02    QA Tech A    Completed
    [thumb] [thumb] [thumb]          ← hot, open on click
    [thumb] Archived                  ← archived, still opens; optional hint

  2026-06-15    QA Tech B    Completed
    [thumb] [thumb]                   ← archived, still opens

  [ Load more ]
```

375 px: title, then a 3-column square grid; names and dates wrap; thumbs stay square and do not overflow; Load more and Retry are `min-h-11` and full width.

Error (any width): short message "Couldn't load photo history." / "No se pudo cargar el historial de fotos." and **Retry / Reintentar**.

A single image that fails to sign: that tile shows "Photo unavailable / Foto no disponible" with a compact Retry; neighbouring thumbs stay visible.

### Estados: vacío / carga / error / prohibido / solo lectura

| State | What the user sees |
|-------|--------------------|
| **Loading** | Card title visible; a labelled spinner (`role="status"`) in the body. Not a blank card. |
| **Empty** | Existing "No visit photos yet. / Aún no hay fotos de visitas." |
| **Error (history)** | Visible error + Retry. Do not reuse the empty message. |
| **Archived, URL ok** | The image (or video poster) renders like a hot photo and opens on click. |
| **Archived, URL fails / R2 down** | That tile is "Photo unavailable" + Retry. Other visits stay. |
| **Forbidden / other company** | 404/403 from the API; the property page already hides other companies' properties. |
| **Technician, older job** | Photos still display. If the file has moved to R2, the app must request a signed URL the same way the portal does — not a raw `report-photos` path that no longer exists. |
| **Read-only company** | History stays visible (it is already read-only). Uploads stay governed by existing rules. |
| **Cleanup not enabled** | No "expired" state. Old archived photos remain openable. |

### Copy (en / es)

Reuse existing keys, and add only what the gap pass needs:

| Key / string | en | es |
|--------------|----|----|
| `photoHistory` | Photo history | Historial de fotos |
| `photoHistoryEmpty` | No visit photos yet. | Aún no hay fotos de visitas. |
| `photoArchived` | Archived (optional hint on an openable thumb) | Archivada |
| `photoUnavailable` | Photo unavailable | Foto no disponible |
| New: history load error | Couldn't load photo history. | No se pudo cargar el historial de fotos. |
| New / reuse: Retry | Retry | Reintentar |

No customer-facing email or SMS copy. This ticket never messages customers.

### ¿Lo puede hacer el agente de operaciones?

The ops agent may later answer "show last month's photos for QA Property A" using the same company-scoped signed URLs. This ticket does not add tools, writes, or emails for the agent.

### Criterios UX

- **AC-UX-1:** No new sidebar item and no new route. Photo history stays on `/properties/[id]`; job photos stay on the job report. Asserted in `Navigation.test.tsx` (no `/archive`, no "Photo archive" / "Archivo de fotos" link).
- **AC-UX-2:** Office users and technicians can open both hot and archived photos for their own company. Another company's photos never appear. Free vs paid does not hide history (retention is a backend policy, not a blank screen).
- **AC-UX-3:** Empty, loading, history error + Retry, and per-image unavailable + Retry match the table above. Empty is not used as a stand-in for an error. "Archived" is not used as a stand-in for a photo that should have been openable.
- **AC-UX-4:** 1280 px uses a wider thumb grid (6 columns as today); 375 px uses 3 columns. Thumbs stay square, truncate rather than overflow. Retry / Load more are at least `min-h-11`.
- **AC-UX-5:** en/es parity for every new or changed string.

## Problem

Visit photos already live in a private Supabase Storage bucket. The library will keep growing (most existing files are already older than 30 days). Supabase Storage is billed after the Pro included 100 GB, and egress after the included 250 GB, at a higher unit rate than Cloudflare R2, which charges no egress. Archive code exists but is unsafe to turn on: it uses the wrong column names, would try to hard-delete rows the database forbids, would hide archived photos in Photo history, and — if cleanup ran without R2 — would delete hot files past retention. There is still no Cloudflare account or bucket, and Production shares the database with Development, so a careless enablement would move real files.

## Scope

### In scope

- Formalize the already-written (but disabled) R2 archive for **`report-photos` / `cadenza_report_photos` only**, including videos stored in that bucket.
- Fix the known bugs and UX gaps **before** any enablement (column names, verify-before-delete, signed URLs in Photo history / job reports / the technician app, no hard deletes, no fail-open cleanup).
- A feature flag default **off**, dry-run, QA-tenant allowlist, and batched first run — including the existing photos already past the hot window.
- Document plan retention / hot windows, signed URLs, tenant isolation, how Gabriel pastes R2 credentials himself, costs, and rollback.
- Tests and, after a later approved product PR, a dedicated Playwright spec against Development with QA / `qa-billing` only.

### Non-goals

- A new menu item or a standalone archive page.
- Moving `assets` (avatars) or `job-voice-notes`.
- Creating a Cloudflare account, R2 bucket, API token, or any Vercel / Supabase secret from this docs pass or from an unattended product PR. Gabriel does those steps himself.
- Applying `20261025182500_setup_photo_archive_cron.sql`, enabling `pg_cron`, or adding new archive columns (they already exist).
- Customer or technician email / SMS when a file is archived or expires.
- Changing upload UX, camera flow, or photo types (`before` / `after` / etc.).
- Image transformation / thumbnail generation (the `thumb_path` column stays unused unless a later ticket needs it).

## Requirements

1. **Placement.** No new navigation item and no new route. Viewing stays on the property Photo history card and the job report, plus the existing technician job detail.
2. **Hot path unchanged.** New uploads continue to go to private `report-photos` under `{company_id}/...` with the user JWT and existing RLS. `storage_tier` starts as `hot`.
3. **Archive rule.** When the flag is on, a server-side job considers photos with `storage_tier = 'hot'`, `is_deleted = false`, and `created_at` older than that company's `photo_hot_storage_days` (default 30). This includes photos that already exist today, not only files uploaded after launch.
4. **Verify then cut over.** For each file: download from Supabase → `PutObject` to R2 at `{company_id}/{year}/{photo_id}{extension}` → `HeadObject` or `GetObject` succeeds → update `storage_tier`, `archive_key`, `archived_at`, `size_bytes` → only then `remove` the Supabase object. If any step fails, leave the row hot and keep the Supabase object. Never clear `storage_path` until the R2 object is verified (or keep `storage_path` as historical metadata even after the object is gone — but then Photo history must not treat a missing path as "archived with no URL").
5. **Viewing.** Photo history, job reports, `GET /api/photos/[id]`, and the technician signed-URL helper must open archived files via a short-lived signed URL. The office must not see a dead "Archived" tile for a file that exists in R2.
6. **Signed URLs and isolation.** R2 bucket is private (no public development URL, no public bucket access). Signed URLs expire in 1 hour. The issuer checks the user JWT and that `profile.company_id = photo.company_id`, and only signs that row's `archive_key` / `storage_path`. Another company's prefix is never listed or signed. Responses use `Cache-Control: no-store`.
7. **Flag.** `PHOTO_ARCHIVE_ENABLED` (or equivalent) defaults to false in every environment. Missing or false means the job is a no-op even if R2 keys exist. An optional allowlist of QA company IDs can be required for the first enablement.
8. **Batching.** Each run has a hard cap (recommend 50 objects) so the first backfill of ~3,866 eligible rows cannot run away. Progress is idempotent (already-`archive` rows are skipped).
9. **Cleanup.** Off by default. If later enabled, only rows with `storage_tier = 'archive'`, a verified `archive_key`, and `created_at` older than `photo_retention_days` are considered. Soft-delete the row (`is_deleted = true`) and then delete the R2 object. **Never** delete hot Supabase objects just because R2 is not configured. **Never** hard-delete the metadata row.
10. **Credentials.** See "R2 credentials in Vercel" below. The agent never creates tokens, never pastes values, and never prints secrets.
11. **No customer messages.** This ticket never emails or texts customers or technicians.
12. **No schema from this pass.** Do not add or apply a migration. The archive columns are already live. Do not apply the unapplied pg_cron migration.

## Acceptance criteria

- **AC-1.** With the flag off (default), no photo is copied or deleted, even if R2 keys are present. The job reports `archiving_enabled: false` (or equivalent) and exits 200.
- **AC-2.** With the flag on, a QA company's hot photo older than the hot window is copied to R2 under `{company_id}/{year}/{photo_id}.ext`, the row becomes `storage_tier = 'archive'` with `archive_key` and `archived_at` set, `size_bytes` filled, and the Supabase object is removed only after a successful Head/Get on R2.
- **AC-3.** Existing photos already past the hot window are eligible (backfill), processed in batches of at most the cap per run. Photos newer than the window stay hot. Soft-deleted rows are skipped.
- **AC-4.** Photo history, the job report, `GET /api/photos/[id]`, and the technician job detail all open an archived QA photo via a signed URL. The static non-clickable "Archived" tile is not the success state.
- **AC-5.** A user from company B cannot obtain a signed URL for company A's photo (403/404). Unauthenticated requests to `/api/photos/[id]` are 401. The signed URL is scoped to one object and expires in one hour.
- **AC-6.** If download, upload, or verify fails, the row stays `hot` and the Supabase object remains. The run records the error and continues with the next photo.
- **AC-7.** A failed history load or a failed per-image sign shows a visible error and Retry, not the empty state.
- **AC-8.** No new sidebar item or `/archive` (or similar) route exists.
- **AC-9.** Cleanup, if invoked while disabled or without R2, is a no-op and does not delete hot files. When (and only when) cleanup is explicitly enabled, it soft-deletes eligible archived rows and removes only those R2 objects; it never `DELETE`s the metadata row.
- **AC-10.** Dedicated Playwright E2E against Development, QA / `qa-billing` only, covers flag-off no-op, a successful archive of a QA fixture (or a test double of R2), opening the archived thumb, tenant isolation, and a history error + Retry. No real customer files. No secrets in logs or the repo.
- **AC-UX-1…5.** As in Análisis UX previo.

## Data model & API

No new tables or columns. Already on the shared database:

| Object | Role |
|--------|------|
| `cadenza_report_photos.storage_path` | Path in `report-photos` while hot. |
| `cadenza_report_photos.storage_tier` | `hot` or `archive`. |
| `cadenza_report_photos.archive_key` | R2 object key after a verified copy. |
| `cadenza_report_photos.archived_at` | When the cut-over succeeded. |
| `cadenza_report_photos.size_bytes` | Fill on upload and/or archive. |
| `cadenza_report_photos.is_deleted` | Soft delete only. |
| `cadenza_billing_plans.features` | `photo_hot_storage_days`, `photo_retention_days`, `photo_archive_provider`. |
| `storage.buckets` / `report-photos` | Private hot bucket. Unchanged. |
| R2 bucket `cadenza-photos-archive` | Private; created by Gabriel, not by this pass. |

Preferred control plane after approval: a Vercel cron hitting an authenticated `POST /api/cron/archive-photos` (same `CRON_SECRET` pattern as `monday-digest` and the other `/api/cron/*` routes), not `pg_cron`. `GET /api/photos/[id]` stays the signing endpoint (add `Cache-Control: no-store`). History and report APIs may call the same signing helper server-side so the client does not need a second hop.

## Costs (public list prices, checked 7 Dec 2026)

Sources: [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/) and [Supabase pricing](https://supabase.com/pricing) / [Storage pricing](https://supabase.com/docs/guides/storage/pricing). Figures exclude tax. Recheck before a product PR if either page has changed.

| Meter | Cloudflare R2 Standard | Supabase (Pro organization) |
|-------|------------------------|-----------------------------|
| Storage | $0.015 / GB-month; first 10 GB-month / month free | 100 GB included, then $0.0213 / GB-month |
| Writes / Class A | $4.50 / million; first 1 million / month free | Not separately metered the same way |
| Reads / Class B | $0.36 / million; first 10 million / month free | Not separately metered the same way |
| Egress to the internet | **Free** | 250 GB uncached included, then $0.09 / GB; 250 GB cached included, then $0.03 / GB |
| Infrequent Access (R2 only) | $0.01 / GB-month + $0.01 / GB retrieval, 30-day minimum; **no free tier** | — |

`size_bytes` is unset today, so this ticket cannot quote a precise current bill. A few thousand visit JPEGs is likely low single-digit GB — **inside both the R2 free 10 GB and the Supabase included 100 GB** — so the near-term storage bill is about $0 either way. The reason to archive is growth and **egress**: once the organization exceeds 250 GB / month leaving Supabase (photos, videos, other services share that quota), overage is $0.09 / GB, while the same reads from R2 are $0. Worked example, not a forecast: 50 GB stored only in R2 Standard ≈ (50 − 10) × $0.015 = **$0.60 / month** + free egress; 50 GB only in Supabase Storage is still within the 100 GB included quota, but every download competes with the 250 GB egress allowance.

**Recommendation:** use R2 **Standard**, not Infrequent Access. Visit history is re-read; IA adds retrieval fees and a 30-day minimum and has no free tier.

## R2 credentials in Vercel (Gabriel pastes live keys himself)

The agent and any later product PR **do not** create a Cloudflare account, bucket, or token, and **do not** write or print secret values. After this spec is approved and a product PR is ready:

1. Gabriel creates the Cloudflare account (if it still does not exist) and a **private** R2 bucket named `cadenza-photos-archive` (no public access, no `r2.dev` public link).
2. Gabriel creates an R2 API token limited to **Object Read & Write** on that bucket (not account-wide if the dashboard allows a scope).
3. Gabriel pastes these **names** into the Vercel project `cadenza.app`, **Production and Preview**, and into the Supabase project's Edge Function secrets only if we still deploy the Deno functions. Values never go in the repo, in `.env.example` beyond the names, or in chat:

   - `R2_ENDPOINT` — `https://<account-id>.r2.cloudflarestorage.com`
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   - `R2_BUCKET_NAME` — `cadenza-photos-archive`
   - `PHOTO_ARCHIVE_ENABLED` — `false` until Gabriel deliberately turns it on
   - Optional: `PHOTO_ARCHIVE_COMPANY_ALLOWLIST` for the first QA-only runs

4. The existing `CRON_SECRET` already used by other `/api/cron/*` routes authorizes the job. No new customer-email flag is required.
5. Confirm Preview and Production both have the flag **off** after the keys are pasted. A preview deployment must not archive production data.

## Rollback

1. Set `PHOTO_ARCHIVE_ENABLED=false` (and disable cleanup if it was on). New runs become no-ops. Uploads already go to Supabase and keep doing so.
2. For any row already `storage_tier = 'archive'`, copy the R2 object back to `report-photos` at `storage_path` (or a restored path), verify, then set `storage_tier = 'hot'` and clear `archive_key` / `archived_at`. **Do not delete the R2 object until the Supabase copy verifies.**
3. Leave the bucket and keys in place until the restore finishes; then Gabriel can remove the secrets if he wants a full off-ramp.
4. Database columns stay; they are harmless while every row is `hot`.

There is no schema rollback to apply.

## Edge cases

- Flag off + keys present: no-op (AC-1).
- Keys missing + flag on: no-op, visible error in the job log, no deletes.
- Photo older than hot window but still needed tonight: it becomes archived and must still open (AC-4).
- Technician removes a photo before the job runs: `is_deleted` or a missing storage object → skip.
- Video in `report-photos`: same pipeline, same signed URL; do not transcode.
- `storage_path` and `archive_key` for another company: never signed.
- Shared database: there is no separate "staging" project. QA tenants and the flag are the safety net, not a second cluster.
- Cleanup cron must not be scheduled in the product PR unless a later approval says so.
- Known bugs in the current Deno functions are blockers, not "optional cleanup."

## Preguntas abiertas para Gabriel

1. **Limit this ticket to visit files in `report-photos` (`cadenza_report_photos`, including videos in that bucket), and leave avatars and voice notes where they are?**
   **Recommendation:** Yes. Avatars and voice notes are different buckets and different tickets.

2. **Archive existing photos already older than the hot window, or only photos uploaded after we turn the flag on?**
   **Recommendation:** Existing photos too — otherwise the large already-old library stays in Supabase forever. Almost all of the 3,867 active hot rows are already older than 30 days, so the first runs must be **batched** (cap per run), **flagged**, and preferably limited to a QA company allowlist until a dry-run / small batch looks right.

3. **Keep the live plan windows: 30 days hot for every plan; retention 30 (Free), 365 (Standard), 2555 (Pro)?**
   **Recommendation:** Keep Standard and Pro as they are. For Free, 30 days hot and 30 days retention would make a file eligible to be archived and purged on the same day. Until cleanup is explicitly approved, **do not purge Free (or any) photos**. If cleanup is approved later, set Free retention strictly greater than the hot window (for example 90 days) or skip archive+purge on Free and leave those files in Supabase until they age out under a documented rule.

4. **Enable the retention cleanup job in this ticket?**
   **Recommendation:** No. Ship archive + viewing first. Cleanup stays off. If it is ever enabled, soft-delete only, archived rows only, and never delete hot files because R2 is missing (the current cleanup function is unsafe as written).

5. **Who creates the Cloudflare account, the `cadenza-photos-archive` bucket, and the API token, and who pastes the keys?**
   **Recommendation:** Gabriel, in the Cloudflare and Vercel / Supabase dashboards. The agent never creates those resources and never prints or pastes secret values. The product PR can document the names and the flag defaulting to `false`.

6. **Should keys being present be enough to start archiving, as the current Edge Function does?**
   **Recommendation:** No. Require `PHOTO_ARCHIVE_ENABLED=true` as well. Production and Development share a database, so a preview or a forgotten secret must not start a backfill.

7. **Drive the nightly job from a Vercel cron (`/api/cron/archive-photos`) like the other Cadenza jobs, and leave the unapplied `pg_cron` migration unapplied?**
   **Recommendation:** Yes. `pg_cron` is not enabled on the shared project, and that migration was never applied. Do not apply it.

8. **Use R2 Standard storage (not Infrequent Access)?**
   **Recommendation:** Yes. History is re-read; IA adds retrieval fees and a 30-day minimum and has no free tier. At likely current volumes the Standard free 10 GB may cover us anyway.

9. **Signed URLs: private bucket, 1-hour expiry, JWT + company check, no public `r2.dev` URL?**
   **Recommendation:** Yes. Same 1-hour TTL already used for hot photos.

10. **Is the rollback "flag off, then restore from R2 to Supabase and only then delete R2 objects" acceptable?**
    **Recommendation:** Yes. There is no schema to roll back.

## AC → test traceability

| AC | Tests |
|----|--------|
| AC-1 | Unit test of the job with flag off / keys missing; Playwright does not require R2 |
| AC-2, AC-3 | Unit/integration of the copy-verify-cutover helper with a fake S3; batched cap; skip `is_deleted` |
| AC-4 | Photo history and report mapping tests (archived + URL); technician signed-URL helper; Playwright opens a QA archived thumb |
| AC-5 | `/api/photos/[id]` 401 / 403 / 404 tests; two-tenant Playwright |
| AC-6 | Helper tests: upload or verify failure leaves `storage_tier = 'hot'` and does not `remove` |
| AC-7 | PhotoHistory error + Retry component test |
| AC-8 | `Navigation.test.tsx` |
| AC-9 | Cleanup no-op tests (flag off, R2 missing, hot row must survive); soft-delete path when enabled |
| AC-10 | New `admin-portal/e2e/photo-archive.spec.ts` against Development, QA / `qa-billing` only |
| AC-UX-1…5 | Navigation test, 375/1280 screenshots, i18n parity |

## As built

- **What shipped:** an archive pipeline to Cloudflare R2 that is **off by default**.
  - **Cron:** Vercel cron `GET /api/cron/archive-photos`, daily at `0 8 * * *` (in `admin-portal/vercel.json`). It requires `Authorization: Bearer CRON_SECRET` and supports `?dry_run=1`.
  - **Libraries:** `src/lib/r2.ts`, `src/lib/photo-archive.ts`, and `src/lib/photo-urls.ts`. Each photo goes copy → HEAD size check → guarded row update → remove the hot copy, in batches of 50 (`PHOTO_ARCHIVE_BATCH_SIZE`, max 200). Only plans with `photo_archive_provider = r2` are archived; Free is skipped.
  - **`GET /api/photos/[id]`:** signs hot and archived photos for 1 hour, with JWT (cookie or bearer) and `company_id` checks.
  - **Photo history and job/service reports:** archived photos open, show an "Archived" hint, and errors show Retry.
  - **Technician app:** archived photos open through the portal endpoint.
- **PR:** [#105](https://github.com/AGASocial/caicos-pool-service/pull/105) squash `3630fac` → `develop`; [#106](https://github.com/AGASocial/caicos-pool-service/pull/106) merge `c643adc` → `main`.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-32 (In Progress until Gabriel enables it)
- **Enablement guards:** the job runs only when `PHOTO_ARCHIVE_ENABLED=true`, **and** all four `R2_*` variables are set, **and** `PHOTO_ARCHIVE_COMPANY_ALLOWLIST` is set or `PHOTO_ARCHIVE_ALL_COMPANIES=true`. Otherwise it returns `{"enabled":false,"reason":…}` and touches nothing. Viewing already-archived photos needs only the `R2_*` variables, not the flag.
- **Notes / deltas from this spec:**
  - No migration (the archive columns already existed). The pg_cron migration `20261025182500` was **not** applied.
  - The PR #16 Edge Functions `archive-photos` and `cleanup-archived-photos` were neutralized: they return 410 `superseded` and touch no data. They were never deployed.
  - Retention cleanup stays off. There is no hard delete of rows or hot files outside the verified cutover.
  - No Vercel env var and no Cloudflare resource was created by this work. As of the ship date, R2_* and PHOTO_ARCHIVE_* are not set in Vercel.
  - Rollback restore (R2 → Supabase) is documented but not built.
  - Out-of-scope fix: the `VoiceNotes` search input overflowed by 12 px at 375 px.
  - E2E: `e2e/photo-archive.spec.ts`, 5/5 locally against Development with a local R2 stub (QA tenants). In CI, only the known Stripe-webhook flakes failed (billing-dunning, billing-stripe #5), and #105 was merged with `--admin`.
  - Video: https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-32-photo-archive-r2.mp4
