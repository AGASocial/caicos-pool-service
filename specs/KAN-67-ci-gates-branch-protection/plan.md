# KAN-67 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-67 |
| **Status** | Proposed |

Docs first. **GitHub branch protection toggles are manual (Gabriel).** Optional docs/workflow PR after approval.

## Approach

1. Freeze the required-check name list from current `e2e-qa.yml` jobs.
2. Gabriel enables: Require PR, required checks, strict up-to-date, keep force-push off; consider enforce_admins.
3. Expand `docs/QA.md` with flake/re-run playbook and protection checklist.
4. Verify with a throwaway failing PR (close without merge).

## Components

| Area | Change |
|------|--------|
| GitHub settings | Manual on `develop` |
| Workflows | Only if adding explicit `next build` (optional) |
| Docs | `docs/QA.md` |
| DB / UI | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Job rename orphans required checks | Doc rename procedure; update settings same PR |
| Strict mode merge friction | Rebase/update branch; acceptable |
| Admin bypass | Prefer `enforce_admins` after break-glass plan |

## Test plan

- API readback of protection settings.
- Manual merge-button check on failing PR.

## Rollout

- Gabriel applies settings → docs PR → mark Built. No migration. No new secrets.
