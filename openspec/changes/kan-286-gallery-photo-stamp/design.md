# Design: KAN-286

Jira: https://agasocial.atlassian.net/browse/KAN-286

> Privacy: no customer data. Specs only on this branch.
> **No migrations** in the recommended design.

## UX analysis

See full Análisis UX previo in `specs/KAN-286-gallery-photo-stamp/spec.md` (AC-UX-1..5). Summary: technician on job detail / can't-service taps From Gallery → each asset runs burn-in with timestamp, address lines, Gallery line → thumbs update; permissions/errors never silently attach unstamped on the success path.

## ADR-001 — Stamp gallery at attach (no EXIF, no block, no docs-only)

See `specs/KAN-286-gallery-photo-stamp/decisions.md`. Reuses `PhotoWithOverlay` + `getPhotoOverlayInfo` with property-address fallback and Gallery/Galería line. Preserves ADR-008 gallery Simulator gate.

## ADR-002 — No photo_source column in v1

Burn-in is sufficient. Optional SQL deferred in plan.md with **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**.

## Rollback

Revert the technician-app PR. Historical unstamped uploads stay as-is. No schema rollback.

## As shipped

_(fill after implementation PR)_
