# KAN-150 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-150 |
| **Status** | Proposed |

Docs-only process change. **Await Gabriel: rescope vs close.**

## Approach

1. Gabriel answers question 1 (rescope vs close).
2. If either path: update `docs/QA.md` with the new video rule (so agents stop following the old DoD).
3. Grep/remove obsolete “MP4 every PR / bot login” instructions.
4. No bot-browser GitHub login work; no CI video-on-by-default.

## Components

| Area | Change |
|------|--------|
| Docs | `docs/QA.md` (+ maybe `specs/README.md` lifecycle note) |
| Playwright config | Already supports `PLAYWRIGHT_VIDEO` — no change expected |
| CI | Keep video off |
| Product / DB | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Agents follow old Jira text | Spec + docs supersede; Gabriel closes or updates Jira |
| Disk full from videos | Mandate `/Volumes/extension` |
| Secret leakage in recordings | Mask passwords; trim login; test mode only |

## Test plan

- Doc review; optional dry-run recording path on external volume.

## Rollout

- Docs PR after Gabriel decides. Do not merge this specs branch as a substitute for that decision. No migration. No new secrets.
