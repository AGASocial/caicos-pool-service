# KAN-281 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-281

## Planning

- [ ] 1.1 SDD `specs/KAN-281-guided-onboarding-wizard/{spec,plan,decisions,tasks}.md`
- [ ] 1.2 Gabriel approves spec (incl. Análisis UX previo + no-migration recommendation)

## Implementation (after approval — not this branch)

- [ ] 2.1 `getSetupProgress` helper + unit tests (AC-6)
- [ ] 2.2 Company PATCH API (phone/name/address) if still missing
- [ ] 2.3 Replace `/wizard` stub with 4 skippable steps; reuse invite / PropertyForm / routes+stops (AC-2..5)
- [ ] 2.4 `onboarding/success` → wizard CTA (AC-1); Free subscribe → wizard (if approved)
- [ ] 2.5 Hoy setup card + en/es (AC-7, AC-UX-*)
- [ ] 2.6 Grandfather / no forced redirect for existing data (AC-8)
- [ ] 2.7 Confirm no new nav item (AC-9)
- [ ] 2.8 E2E QA tenant happy path + skip path
- [ ] 2.9 As-built + PR links; Status → Built

## Explicitly out of this docs commit

- [ ] ~~Migration~~ — not required for recommended design (AC-10)
