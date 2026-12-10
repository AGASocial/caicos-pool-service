# KAN-65 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-65 |
| **Status** | PO-reviewed — pending Gabriel's approval for code |

Docs first. **No product code or migration from this docs branch.** Follow-up PRs only for agreed gaps.

## Approach

Treat KAN-65 as **gap-close on an existing pipeline**: inventory in `spec.md`, the PO has settled the CI allowlist and properties/routes depth (ADR-005..009); after Gabriel approves `spec.md`, a small docs + smoke PR.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| API / cron | None |
| Admin UI / Mobile | None (tests only) |
| Workflow | Allowlist unchanged (`full-flow` + `billing-*`); the list smoke lives in one of those files (or a thin spec added to the list) |
| E2E | Properties + Routes list smoke with signed-in QA admin (AC-8); no create/assign |
| Docs | `docs/QA.md` — CI allowlist, flake playbook, video rule pointer, `skipped` not in CI, base URL never prod |
| Secrets | Names only; values via Gabriel / GitHub Secrets (KAN-69) |

## Sequencing (after approval)

1. Confirm GitHub required checks names match `docs/QA.md` (coordinate with KAN-67).
2. Add the Properties/Routes authenticated list smoke (seed rows, no create/assign) to `full-flow` or a thin spec inside the allowlist.
3. Document CI allowlist, `skipped` not in CI, and the never-prod base URL default.
4. Close ticket as gaps-and-docs when ACs met; leave feature-spec sprawl out of CI.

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
