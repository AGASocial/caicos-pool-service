# KAN-286 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-286

## Planning

- [x] 1.1 SDD `specs/KAN-286-gallery-photo-stamp/{spec,plan,decisions,tasks}.md`
- [x] 1.2 OpenSpec change `openspec/changes/kan-286-gallery-photo-stamp/`
- [ ] 1.3 **Gabriel approves this spec** (Análisis UX, ADR-001 stamp strategy, no migration)

## Implementation (after approval — not this branch)

- [ ] 2.1 Extend overlay helper: Gallery/Galería line + property-address fallback (AC-1, AC-2, AC-UX-3)
- [ ] 2.2 `pickFromGallery` in `job/[id].tsx` runs `PhotoWithOverlay` before push (AC-1, AC-UX-1)
- [ ] 2.3 Same for `cant-service.tsx` gallery path (AC-3)
- [ ] 2.4 Stamp failure / permission states — no silent unstamped attach (AC-UX-4)
- [ ] 2.5 en/es strings for source line + failure copy (AC-UX-5)
- [ ] 2.6 Unit tests for overlay helper fallbacks (AC-2)
- [ ] 2.7 Update `LIVE-CAMERA.md` + `docs/qa/app-tecnico.md` §6 (AC-6)
- [ ] 2.8 Maestro: gallery path still green; assert overlay when feasible (AC-6)
- [ ] 2.9 Confirm ProfileAvatar untouched (AC-7)
- [ ] 2.10 As-built + PR links; Status → Built

## Explicitly out of this docs commit

- [ ] ~~App code / EAS / Vercel~~
- [ ] ~~Apply any `photo_source` migration~~ — not recommended; SQL only deferred in `plan.md`
