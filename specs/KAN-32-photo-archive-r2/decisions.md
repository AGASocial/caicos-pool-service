# KAN-32 — Decision log

ADR-style entries. Chronological. All ADRs below were **Accepted** by Gabriel (all 10 recommendations approved).

---

## ADR-001: Scope is visit files in `report-photos` only

**Status:** Accepted

### Context

The ticket is "photo archive." The repo also stores profile avatars in `assets` and voice notes in `job-voice-notes`. Existing archive code only knows `cadenza_report_photos`.

### Options

1. Archive only `report-photos` (images and videos in that bucket).
2. Also move avatars and voice notes in this ticket.
3. Archive new report photos only, and leave everything else including old report photos in Supabase.

### Decision

Option 1.

### Consequences

- Positive: one pipeline, one bucket, matches the code that already exists.
- Negative / follow-ups: avatars and voice notes stay on Supabase Storage until a later ticket.

---

## ADR-002: Existing photos past the hot window are in scope, but the first run is a gated backfill

**Status:** Accepted

### Context

3,866 of 3,867 active hot rows are already older than 30 days. "New photos only" would leave almost the entire library in Supabase. A naïve first cron would try to move all of them at once, on the shared database.

### Options

1. Backfill existing eligible photos, in batches, behind a flag and a QA allowlist.
2. New uploads only.
3. One-shot migration of every old photo in a single run.

### Decision

Option 1.

### Consequences

- Positive: the cost and quota win applies to the real library; the cap prevents a runaway night.
- Negative / follow-ups: the backfill will take many nights at 50 objects per run unless Gabriel later raises the cap after a successful pilot.

---

## ADR-003: Cleanup stays off in this ticket

**Status:** Accepted

### Context

The existing cleanup function deletes hot files when R2 is not configured and issues a hard `DELETE` that the `cadenza_prevent_hard_delete` trigger will reject. Free's 30/30 windows would also make a file eligible to archive and purge immediately.

### Options

1. Do not enable cleanup; rewrite any remaining code as a no-op unless a later, explicit flag is turned on; if it ever runs, soft-delete archived rows only.
2. Enable cleanup in the same PR as archive.
3. Keep the current "delete hot files if R2 is missing" behaviour.

### Decision

Option 1.

### Consequences

- Positive: no accidental data loss; retention policy can be revisited once viewing is proven.
- Negative / follow-ups: R2 usage will grow until a later cleanup decision.

---

## ADR-004: A dedicated feature flag, not "keys present," starts the job

**Status:** Accepted

### Context

The current Edge Function starts work as soon as the four `R2_*` variables exist. Production and Development share a database. Preview deployments and secret setup would otherwise be enough to start a backfill.

### Options

1. Require `PHOTO_ARCHIVE_ENABLED=true` (plus the keys). Default false everywhere.
2. Treat keys as the enablement switch.
3. A database setting on each company.

### Decision

Option 1, with an optional QA company allowlist for the first enablement.

### Consequences

- Positive: Gabriel can paste keys safely and turn the flag on later.
- Negative / follow-ups: one more env var to remember in Vercel Production and Preview.

---

## ADR-005: Vercel cron, not the unapplied pg_cron migration

**Status:** Accepted

### Context

`20261025182500_setup_photo_archive_cron.sql` is on `develop` but not applied. `pg_cron` is not enabled on the shared project. Other Cadenza jobs already use `/api/cron/*` and `CRON_SECRET`. The migration also schedules cleanup and depends on unset `app.supabase_url` / `app.cron_secret`.

### Options

1. Add `POST /api/cron/archive-photos` and a Vercel cron; leave the pg_cron migration unapplied.
2. Apply the existing migration and use Edge Functions + pg_cron.
3. Manual curl only, no schedule.

### Decision

Option 1.

### Consequences

- Positive: same control plane as monday-digest and the other crons; no new extension on the shared database.
- Negative / follow-ups: the Deno functions can stay in the tree as dead or later-deleted code; `DEPLOYMENT-GUIDE.md` should be updated in the product PR so nobody applies the old SQL.

---

## ADR-006: Gabriel creates Cloudflare resources and pastes secrets himself

**Status:** Accepted

### Context

The ticket was postponed because there was no Cloudflare account. Standing rule: the agent never prints secrets. Vercel production env must not be changed by the agent.

### Options

1. Gabriel creates the account, private bucket, and scoped token, and pastes `R2_*` plus `PHOTO_ARCHIVE_ENABLED=false` in the dashboards.
2. The agent creates the bucket and sets Vercel env vars.

### Decision

Option 1.

### Consequences

- Positive: no secret leaves the dashboards through this agent; production env stays under Gabriel's control.
- Negative / follow-ups: enablement cannot start until those manual steps are done.

---

## ADR-007: Fix viewing and the known bugs before any enablement

**Status:** Accepted

### Context

Archive code uses `file_path` / `service_job_id`. Photo history treats archived rows as non-openable. Job reports and the technician helper only sign `report-photos`. Cleanup hard-deletes.

### Options

1. Treat those fixes as blockers in the product PR, before the flag may be turned on.
2. Turn R2 on first and fix viewing later.

### Decision

Option 1.

### Consequences

- Positive: the first archived file is still visible in the office and in the technician app.
- Negative / follow-ups: the product PR is larger than "set four env vars."

---

## ADR-008: R2 Standard storage class, 1-hour private signed URLs

**Status:** Accepted

### Context

R2 Infrequent Access is cheaper per GB but charges retrieval, has a 30-day minimum, and has no free tier. Photos in history are re-read. Hot photos already use 1-hour signed URLs.

### Options

1. Standard class; private bucket; 1-hour signed URLs after JWT + company check; no public `r2.dev` access.
2. Infrequent Access for anything older than 30 days.
3. Public bucket URLs.

### Decision

Option 1.

### Consequences

- Positive: predictable, cheap-enough storage and no surprise retrieval bill; same isolation story as today's bucket.
- Negative / follow-ups: if the library becomes very large and rarely read, a later ticket could consider IA for a subset.

---

## ADR-009: Rollback is flag-off plus restore from R2, not a schema change

**Status:** Accepted

### Context

The archive columns are already live and harmless while rows stay `hot`. Objects, not tables, are what move.

### Options

1. Flag off; copy R2 → `report-photos`; verify; set `storage_tier = 'hot'`; only then delete R2 keys.
2. Drop the archive columns.
3. Delete R2 objects first.

### Decision

Option 1.

### Consequences

- Positive: reversible without a migration; no data loss if restore is done in that order.
- Negative / follow-ups: a full restore of a large backfill takes time and should be scripted in the product PR (flagged off by default).
