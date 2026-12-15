# KAN-288 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-288

## Planning

- [x] 1.1 SDD `specs/KAN-288-close-day/{spec,plan,decisions,tasks}.md`
- [x] 1.2 OpenSpec change `openspec/changes/kan-288-close-day/`
- [ ] 1.3 **Gabriel approves this spec** (Análisis UX, ADR-001 no migration, ADR-002 progress)

## Implementation (after approval — not this branch)

- [ ] 2.1 Close day CTA enablement via `isJobClosedForDay` (AC-1)
- [ ] 2.2 Summary sheet counts + list (AC-2, AC-UX-3)
- [ ] 2.3 Confirm → local acknowledgment; Cancel path (AC-3, AC-6)
- [ ] 2.4 Align progress numerator/copy if ADR-002 approved (Maestro regex)
- [ ] 2.5 en/es strings (AC-UX-5)
- [ ] 2.6 Blocked / empty / race states (AC-UX-4)
- [ ] 2.7 Maestro `04-close-day.yaml` + `docs/qa/app-tecnico.md` §8 (AC-5)
- [ ] 2.8 Confirm no `Navigation.tsx` change; document admin Live Status Board (AC-4, AC-UX-2)
- [ ] 2.9 As-built + PR links; Status → Built

## Explicitly out of this docs commit

- [ ] ~~App code / EAS / Vercel~~
- [ ] ~~Apply day_closures migration~~ — not recommended; SQL only deferred in `plan.md`
