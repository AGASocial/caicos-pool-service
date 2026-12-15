# KAN-287 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-287

## Planning

- [x] 1.1 SDD `specs/KAN-287-job-directions/{spec,plan,decisions,tasks}.md`
- [x] 1.2 OpenSpec change `openspec/changes/kan-287-job-directions/`
- [ ] 1.3 **Gabriel approves this spec** (Análisis UX, ADR-001 URL strategy)

## Implementation (after approval — not this branch)

- [ ] 2.1 Add `openJobDirections` (or equivalent) URL helper + unit tests (AC-1, AC-2, AC-3)
- [ ] 2.2 Replace DIRECTIONS `View` with `Pressable` + `Linking.openURL` + alerts (AC-UX-1, AC-UX-4)
- [ ] 2.3 `testID="job-directions"` + a11y label (AC-4)
- [ ] 2.4 en/es unavailable / open-failed strings (AC-UX-5)
- [ ] 2.5 `app.json` schemes **only if** required (AC-5)
- [ ] 2.6 Update `docs/qa/app-tecnico.md` §5; optional Maestro visible assert (AC-6)
- [ ] 2.7 As-built + PR links; Status → Built

## Explicitly out of this docs commit

- [ ] ~~App code / EAS / Vercel / DB~~
