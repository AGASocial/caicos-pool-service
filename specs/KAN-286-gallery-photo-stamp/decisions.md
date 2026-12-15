# KAN-286 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-286

ADR-style entries. Chronological. **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Stamp gallery at attach time (attach clock + GPS/property address + Gallery line)

**Status:** Proposed

### Context

KAN-68 run showed gallery attaches without burn-in while camera uses `PhotoWithOverlay`. ADR-008 kept gallery as the Simulator **gate** path (photo count), and `LIVE-CAMERA.md` documented unstamped gallery as current product behavior. KAN-286 is the product fix for the stamp AC.

Options compared:

1. **Stamp at attach** — EXIF date/GPS when present, else now / visit address; mark “from gallery.”
2. **Stamp at attach** — always **now** + GPS reverse-geocode or **property address**; mark “from gallery.” (no EXIF)
3. **Block gallery** for proof photos (camera only).
4. **Keep unstamped** and document only.

### Decision

**(2)** Stamp gallery photos at attach time using the same burn-in pipeline as camera. Timestamp = attach time (`new Date()` / `formatPhotoTimestamp`). Address = existing `getPhotoOverlayInfo()` when location granted; else fall back to the visit **property address** string (already on job detail). Always include a **Gallery / Galería** overlay line.

Reject (1) for v1 (EXIF noise + deps). Reject (3) (breaks ADR-008 / field fallback). Reject (4) as the product outcome (docs update **after** the fix).

### Consequences

- Positive: Camera and gallery proof photos both stamped; Simulator gate still uses gallery; no migration.
- Negative: Multi-select needs sequential burn-in (slightly slower); EXIF original capture time not shown.
- Follow-up: Optional EXIF later only if Gabriel asks; optional `photo_source` column only if analytics need it (`plan.md`).

### Relation to ADR-008 (KAN-68)

ADR-008 remains valid: Simulator gate = gallery + count (+ now stronger stamp expectation). Live camera stays best effort. Update LIVE-CAMERA.md so it no longer describes unstamped gallery as accepted product behavior after this ships.

---

## ADR-002: No database column for photo source in v1

**Status:** Proposed

### Context

Could add `photo_source` on `cadenza_report_photos` for admin filters.

### Decision

**No migration.** Burn-in + Gallery line is enough for humans reading the photo. Shared DB changes need Gabriel’s explicit OK; prefer none.

### Consequences

- Positive: $0 schema risk; ship in app-only PR.
- Negative: Cannot SQL-filter camera vs gallery until a later ticket.
