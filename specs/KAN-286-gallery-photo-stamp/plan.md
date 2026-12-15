# KAN-286 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-286 |
| **Status** | Draft |

## Approach

1. **Docs first.** Gabriel approves `spec.md` (Análisis UX + ADR-001) before app code.
2. Extend gallery handlers in:
   - `technician-app/app/(app)/job/[id].tsx` — `pickFromGallery`
   - `technician-app/app/(app)/job/[id]/cant-service.tsx` — `addPhotoFromGallery`
3. Reuse `PhotoWithOverlay` + `getPhotoOverlayInfo` (or a thin wrapper that adds `sourceLine: Gallery/Galería` and property-address fallback). Prefer a small queue for multi-select so each asset burns before push to `photos[]`.
4. Extend `PhotoOverlayInfo` (or render an extra Text line) for the Gallery source label — burned into pixels; **no** schema change.
5. Unit tests for overlay helper (timestamp always; address fallback; source line). Maestro: gallery path + optional overlay pending assertion; update `LIVE-CAMERA.md` and `docs/qa/app-tecnico.md` §6.
6. **Do not** change ProfileAvatar gallery.

## Grounding (code)

| Path | Role |
|------|------|
| `technician-app/app/(app)/job/[id].tsx` | Camera stamps; gallery does not (~L771–802) |
| `technician-app/components/PhotoWithOverlay.tsx` | Burn-in capture |
| `technician-app/lib/photoOverlay.ts` | Timestamp + GPS reverse-geocode |
| `scripts/sim-company/maestro/LIVE-CAMERA.md` | Documents unstamped gallery as current behavior |
| `specs/KAN-68-maestro-eas-native/decisions.md` ADR-008 | Gallery + count = Simulator gate |

## Migration

**None for v1 (recommended).** Stamp is pixel burn-in only. `cadenza_report_photos` has no source column today; none required.

### Optional deferred column (NOT recommended)

If Gabriel later requires queryable source for admin filters, **do not** invent it in the implementation PR without a new approval. Draft only:

**REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** — do **not** apply from this docs branch. Prod and develop share one database.

```sql
-- OPTIONAL / DEFERRED — KAN-286 photo source (NOT part of recommended v1)
-- REQUIERE APROBACIÓN DE GABRIEL (BD compartida)
--
-- ROLLBACK: DROP COLUMN IF EXISTS photo_source;

ALTER TABLE public.cadenza_report_photos
  ADD COLUMN IF NOT EXISTS photo_source TEXT
    CHECK (photo_source IS NULL OR photo_source IN ('camera', 'gallery'));

COMMENT ON COLUMN public.cadenza_report_photos.photo_source IS
  'Optional KAN-286: camera vs gallery. Prefer burn-in overlay; column only if analytics need it.';

-- RLS: no policy change required if column is on existing RLS-protected table;
-- existing INSERT/SELECT policies on cadenza_report_photos continue to apply.
```

**Rollback (if ever applied):**

```sql
ALTER TABLE public.cadenza_report_photos DROP COLUMN IF EXISTS photo_source;
```

## Rollback (app)

Revert the technician-app PR. Previously uploaded unstamped gallery photos remain as-is (no backfill). Maestro docs revert with the PR.

## Cost

**Migration:** none (v1). **Monthly cost:** $0.

## Test mapping

| AC | Test |
|----|------|
| AC-1, AC-3 | Unit/helper + manual/Maestro gallery attach; inspect overlay accessibility / pending testID |
| AC-2 | Unit: location denied → property address fallback |
| AC-4 | Existing complete-without-photo negative; gallery-only complete happy path |
| AC-5 | Spec/plan review — no migration in PR |
| AC-6 | `scripts/sim-company/maestro/` suite + checklist `docs/qa/app-tecnico.md` §6 |
| AC-7 | Code review: ProfileAvatar untouched |
| AC-UX-* | UX review + en/es screenshots on device/Simulator |
