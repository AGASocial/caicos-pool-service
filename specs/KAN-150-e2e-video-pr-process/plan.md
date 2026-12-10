# KAN-150 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-150 |
| **Status** | PO-reviewed — pending Gabriel's approval for code |

Docs-only process change. **Rescoped** (Gabriel’s decision, PO-recorded 2026-12-10); not closed.

## Approach

1. Update `docs/QA.md` with the new video rule (**done in this branch**): large features only; Mac + `PLAYWRIGHT_VIDEO=on`; `/Volumes/extension`; publish via `e2e-media` branch or `gh release upload`; verify playback on github.com; never videos on code branches; never video in CI.
2. Grep/remove obsolete “MP4 every PR / bot login” instructions.
3. One dry-run on the next large feature to document the exact commands (no secrets).
4. No bot-browser GitHub login work; no CI video, ever; old PRs not retrofitted.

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
| Agents follow old Jira text | Spec + docs supersede; Gabriel updates the Jira description (rescope) |
| Agents try to attach video with `gh` to the PR | Docs say it cannot; use `e2e-media` or `gh release upload` |
| Video committed to a code branch | Rule + review: never; publish via the allowed paths |
| Disk full from videos | Mandate `/Volumes/extension` |
| Secret leakage in recordings | Mask passwords; trim login; test mode only |

## Test plan

- Doc review; one dry-run recording on the external volume, published via `e2e-media` or a release asset, link verified to play on github.com.

## Rollout

- `docs/QA.md` change ships with this docs branch. Do not merge this specs branch as a substitute for Gabriel’s approval. No migration. No new secrets.
