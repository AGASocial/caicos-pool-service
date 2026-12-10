# KAN-150 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-150

> Status: **PO-reviewed — pending Gabriel's approval for code.** Gabriel decided to **rescope** (not close). Docs-only on this branch. **Do not edit Jira from this agent run.**

## Docs (this branch)

- [x] Reframe old MP4-every-PR / bot-browser DoD against current video rule
- [x] Spec / plan / decisions / tasks
- [x] PO answers recorded (questions 1–5; ADR-004..008); “rescope or close” question removed; AC-6..7 added
- [x] `docs/QA.md` updated to the new rule (this branch)
- [ ] **Gabriel approves `spec.md`** (final go)

## Implementation (only after approval)

- [ ] Grep-remove obsolete “embed MP4 in every PR / bot login” instructions elsewhere in the repo
- [ ] Dry-run on one large feature: record on `/Volumes/extension`, publish via `e2e-media` or `gh release upload`, verify it plays on github.com; note the commands (no secrets)
- [ ] Confirm `e2e-qa.yml` never sets `PLAYWRIGHT_VIDEO`
- [ ] Gabriel updates the Jira description (rescope)
- [ ] Fill As built; set Built
- [ ] No migration; no menu items; no prod E2E; no secret values
