# KAN-286 — Gallery photos lack the date/address stamp

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-286 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-68](https://agasocial.atlassian.net/browse/KAN-68) (Maestro / ADR-008 / LIVE-CAMERA.md); report photo ≥1 rule |
| **Status** | Draft — specs only; Gabriel approves before code |
| **PR** | _(none yet — docs branch only)_ |

> Privacy: no customer or staff data. Use QA Sim fixtures only (`qa-sim-*`).
> No secrets. This branch adds **no app code, no migrations applied, no DB writes**.

## What exists today (inventory, `origin/develop`)

| Piece | Today | Gap |
|-------|-------|-----|
| **Camera path** | `takePhoto()` in `technician-app/app/(app)/job/[id].tsx` (~L771–787) calls `getPhotoOverlayInfo()` then `PhotoWithOverlay` (`components/PhotoWithOverlay.tsx`) which burns timestamp + address into the JPEG via `react-native-view-shot` | Works for Take Photo |
| **Gallery path** | `pickFromGallery()` (~L790–802) appends `{ uri }` assets with **no** overlay; same pattern in `job/[id]/cant-service.tsx` `addPhotoFromGallery()` (~L253–266) | Unstamped proof photos |
| **Overlay builder** | `technician-app/lib/photoOverlay.ts` — `formatPhotoTimestamp(new Date())` + reverse-geocode of **current** device location when permission granted; else timestamp only | No gallery / EXIF / property-address path |
| **Complete rule** | `handleComplete` blocks when `photos.length === 0` (`job/[id].tsx` ~L856–860); Maestro + `docs/qa/app-tecnico.md` §6 require ≥1 photo | Gallery still satisfies count without stamp |
| **KAN-68 / ADR-008** | PO accepted Simulator gate = gallery + photo **count** (`job-photos-count` / thumbs); live camera best effort. Documented in `scripts/sim-company/maestro/LIVE-CAMERA.md` and `specs/KAN-68-maestro-eas-native/decisions.md` ADR-008 | Gate does **not** assert burn-in on gallery; product stamp AC still open (KAN-68 log major) |
| **Schema** | `cadenza_report_photos` (`docs/schema.sql`): `storage_path`, `caption`, `photo_type`, no `source` / `stamped` column | Prefer burn-in only — no migration |

### Evidence (KAN-68 run)

- Log: `/Volumes/extension/agent-logs/kan-68.log` — “Gallery photos are not stamped with overlay (camera-only)”; severity major for stamp AC.
- Screenshot: `/Volumes/extension/cadenza-sim/runs/2026-12-14_171815-tech1/screenshots/visit-1-photo.png`
- Checklist: `docs/qa/app-tecnico.md` §6 Photos — gallery attaches thumbs; Take Photo best effort on Simulator.

## Problem

Technicians (and Maestro on Simulator) routinely attach gallery photos to meet the ≥1 photo rule. Only the camera path burns date/time and address into the image. Office and customers can receive unstamped proof photos, which weakens the stamp AC implied by the service form and photo overlay design.

## Scope

### In scope

- Stamp **gallery** attachments on the service form and can't-service photo flows the same visual way as camera (burn-in via `PhotoWithOverlay` or shared helper).
- Decide stamp content: time source, address source, and how to mark “from gallery” (en/es).
- Keep ≥1 photo rule; keep gallery available (required for ADR-008 Simulator gate).
- Update Maestro / `docs/qa/app-tecnico.md` / LIVE-CAMERA.md expectations once product behavior changes.
- EN/ES copy for any new overlay label or alerts.

### Non-goals

- App code or migrations on this docs branch.
- Blocking gallery entirely (breaks Simulator gate and field recovery when camera fails).
- New admin-portal menu items or report UI redesign.
- Paid EXIF libraries or server-side re-stamp of historical uploads.
- Changing R2 / storage bucket layout (KAN-32).

## Análisis UX previo

Required before implementation. Gabriel must approve this section (and the rest of the spec) before coding.

### Usuario y momento

- **Who:** Field technician on an in-progress visit (or can't-service flow).
- **Moment:** After Start Service (or on can't-service), tapping **From Gallery** / **Desde galería** because Simulator has no reliable camera, or the tech prefers an already-taken pool photo.
- **Not for:** Profile avatar gallery (`ProfileAvatar.tsx`) — out of scope; not a proof photo.

### Job story

When I attach a photo from my library to a visit report, I want the same date/time and place stamp burned into the image (and a clear “from gallery” mark), so the office can trust the proof without guessing whether the camera path was used.

### Flujo (AC-UX-1)

1. Tech opens job detail (`app/(app)/job/[id].tsx`, `testID="tech-job-detail"`), starts service.
2. Taps **From Gallery** (`testID="job-from-gallery"`).
3. System photo picker; selects one or more images (existing multi-select).
4. For each asset: app builds overlay (see ADR-001), runs `PhotoWithOverlay` burn-in (same as camera), then adds stamped URI to `photos[]`.
5. Multi-select: process sequentially; show brief pending/overlay state if needed (reuse `pendingOverlay` or a queue).
6. Thumbs appear under `job-photos-count`; Complete still requires ≥1 photo.
7. Can't-service gallery path follows the same stamp rules.

### Dónde vive en la navegación (AC-UX-2)

- Existing job detail photo section and can't-service screen only.
- **No** new tab, **no** admin-portal menu item.

### Text wireframe (AC-UX-3)

Phone (~375):

```
| Job detail — in progress              |
| [Take Photo]  [From Gallery]          |
|                                       |
| (hidden) PhotoWithOverlay burn-in     |
|   overlay lines:                      |
|   Jan 23, 2026 at 8:39:24 AM          |
|   <address lines or property address> |
|   Gallery                             |
|                                       |
| Thumbs: [img][img]  count badge       |
| [Complete & Save Report]              |
```

### Empty / loading / error / offline / permission (AC-UX-4, AC-UX-5)

| State | What the tech sees |
|-------|--------------------|
| **Empty photos** | Existing empty photo area; Complete blocked with `jobDetail.photoRequired` |
| **Loading / burning stamp** | Brief pending overlay capture (reuse camera pending UX); do not add unstamped URI on success path |
| **Gallery permission denied** | Existing alert `jobDetail.galleryPermission` (en/es); no crash |
| **Stamp capture failed** | Error alert; do **not** silently attach unstamped; allow retry or Take Photo |
| **Location denied** | Still stamp **timestamp** + **visit property address** when available; optional “Gallery” line; never block attach solely for GPS |
| **Offline** | Stamp locally (burn-in is on-device); upload waits on existing sync/save path |
| **Multi-select partial failure** | Attach successfully stamped ones; surface error for failed item(s) |

### Copy (en / es)

| Key (suggested) | English | Español |
|-----------------|---------|---------|
| `jobDetail.fromGallery` (existing) | From Gallery | Desde galería |
| `jobDetail.galleryPermission` (existing) | Gallery permission is required… | Se necesita permiso de galería… |
| `photoOverlay.fromGallery` (new) | Gallery | Galería |
| `jobDetail.galleryStampFailed` (new) | Could not stamp that photo. Try again or use Take Photo. | No se pudo sellar esa foto. Inténtalo de nuevo o usa Tomar foto. |

Overlay timestamp format stays as today (`formatPhotoTimestamp`) for consistency with camera photos.

## Requirements

1. Gallery attach on job detail and can't-service SHALL run stamp burn-in before the photo enters the report `photos[]` array (same stored bytes the office later sees).
2. Stamp SHALL include: (a) timestamp per ADR-001, (b) address lines per ADR-001, (c) a bilingual **Gallery / Galería** source line so office can tell camera vs library.
3. Gallery SHALL remain available (do not remove `job-from-gallery`); ADR-008 Simulator gate continues to use gallery.
4. Complete still requires ≥1 photo; stamped gallery photos count.
5. Prefer **no** DB column for photo source (burn-in is sufficient). If Gabriel later requires queryable source, SQL lives in `plan.md` under **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** — not recommended for v1.
6. Update `LIVE-CAMERA.md` and `docs/qa/app-tecnico.md` §6 so gallery is expected to show overlay (timestamp ± address ± Gallery line), not “unstamped product behavior.”
7. Maestro: keep gallery path; add/adjust assertion that overlay was applied when testable (e.g. pending overlay testID / accessibility label), without requiring live camera.

## Acceptance criteria

- [ ] **AC-UX-1:** Gallery attach flow matches Análisis UX (stamp before thumb list).
- [ ] **AC-UX-2:** No new nav / admin menu item.
- [ ] **AC-UX-3:** Overlay shows timestamp + address lines when available + Gallery/Galería line.
- [ ] **AC-UX-4:** Permission denied / stamp failure / offline behave as state table (no silent unstamped attach on success path).
- [ ] **AC-UX-5:** en/es keys for new strings; existing gallery keys unchanged in meaning.
- [ ] **AC-1:** After From Gallery on an in-progress job, each attached photo file contains burned-in timestamp (and Gallery line).
- [ ] **AC-2:** Address lines present when location granted **or** property address fallback applies (ADR-001).
- [ ] **AC-3:** Can't-service gallery path stamps the same way.
- [ ] **AC-4:** Complete still requires ≥1 photo; gallery-only visit can complete.
- [ ] **AC-5:** No migration applied; no `photo_source` column required for v1.
- [ ] **AC-6:** Maestro suite still passes on Simulator using gallery; docs updated (LIVE-CAMERA.md, app-tecnico §6).
- [ ] **AC-7:** Profile avatar gallery remains unstamped (out of scope).

## Open questions (each with recommendation)

1. **EXIF date/GPS vs attach-time / visit address?**  
   **Recommendation:** Do **not** use EXIF for v1. Use **attach time** (`new Date()`) like camera, and address from `getPhotoOverlayInfo()` when GPS works, else **property address** from the loaded job (`cadenza_properties.address`, optionally lat/lng reverse-geocode only if already trivial). EXIF is often wrong (old vacation shots) and needs extra native deps.

2. **Block gallery for “proof” photos?**  
   **Recommendation:** **No.** Breaks ADR-008 Simulator gate and field fallback. Stamp instead.

3. **Keep unstamped and only document?**  
   **Recommendation:** **No** as the product fix. Documenting alone leaves the major stamp gap from the KAN-68 run. Documentation updates follow the stamp fix.

4. **DB `photo_source` column?**  
   **Recommendation:** **No** for v1 — burn-in + “Gallery” overlay line. Defer column unless reporting/analytics need it.

## Migration

**None recommended.** See `plan.md` for optional deferred SQL marked for Gabriel if ever needed.
