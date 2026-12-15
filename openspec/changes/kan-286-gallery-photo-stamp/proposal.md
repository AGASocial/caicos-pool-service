# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-286 · Epic KAN-28 · Related: KAN-68 (ADR-008, LIVE-CAMERA.md)

## Why

Gallery attachments on the technician service form skip `PhotoWithOverlay`, so proof photos often lack the date/address burn-in that camera captures get. KAN-68 marked this major for the stamp AC while still gating Simulator on gallery + photo count.

## What Changes

- Stamp gallery photos at attach time on job detail and can't-service (same burn-in pipeline as Take Photo).
- Overlay uses attach time + GPS/property address fallback + a Gallery/Galería source line.
- Keep gallery available (do not block); update LIVE-CAMERA.md and QA checklist after the fix.
- **No** database migration in the recommended design.

### Non-goals

- App code on this docs branch; EXIF-based stamping; blocking gallery; ProfileAvatar stamping; admin menu items; applying optional `photo_source` SQL.

### Cost / migration

- **Migration:** none (recommended). Optional deferred column only in `specs/KAN-286-gallery-photo-stamp/plan.md` under Gabriel BD approval.
- **Monthly cost:** $0.

## Capabilities

### New Capabilities

- `technician-photo-stamp`: gallery attach burns timestamp/address/source overlay before the photo is stored on the visit report.

### Modified Capabilities

- _(none required — `technician-native-qa` docs/flows update at implement time)_

## Impact

- `technician-app` job detail + can't-service photo paths; `photoOverlay` / `PhotoWithOverlay`; Maestro docs (`LIVE-CAMERA.md`, `docs/qa/app-tecnico.md`).
- Gabriel approves SDD before implementation.
