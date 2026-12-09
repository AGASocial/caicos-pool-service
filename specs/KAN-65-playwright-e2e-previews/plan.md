# KAN-65 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-65 |
| **Status** | Proposed |

Docs first. **No product code or migration from this docs branch.** Follow-up PRs only for agreed gaps.

## Approach

Treat KAN-65 as **gap-close on an existing pipeline**: inventory in `spec.md`, get Gabriel’s answers on CI allowlist and properties/routes depth, then a small docs (+ optional smoke) PR.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| API / cron | None |
| Admin UI / Mobile | None (tests only) |
| Workflow | Possibly extend Playwright file list after approval |
| Docs | `docs/QA.md` — CI allowlist, flake playbook, video rule pointer |
| Secrets | Names only; values via Gabriel / GitHub Secrets (KAN-69) |

## Sequencing (after approval)

1. Confirm GitHub required checks names match `docs/QA.md` (coordinate with KAN-67).
2. Optional: add Properties/Routes authenticated smoke to `full-flow` or `dashboard.spec.ts`.
3. Document CI allowlist explicitly.
4. Close ticket when ACs met; leave feature-spec sprawl out of CI.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| CI time explosion | Strict allowlist (ADR-001) |
| Flakes block merges | retries=2; flake playbook; don’t silently skip E2E job |
| Shared DB damage | QA company seed/cleanup only (KAN-66) |
| Secret leakage in HTML report | Existing evaluate/mask + artifact scan |

## Test plan

- Re-run `e2e-qa.yml` on a no-op PR or existing PR after doc/smoke changes.
- Local: `docs/QA.md` commands against Development.

## Rollout

- Docs (+ optional smoke) PR → `develop`. No prod deploy required for process-only changes.
