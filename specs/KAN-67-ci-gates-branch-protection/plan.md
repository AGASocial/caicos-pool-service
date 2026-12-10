# KAN-67 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-67 |
| **Status** | PO-reviewed — pending Gabriel's approval for code |

Docs first. **GitHub branch protection toggles are manual (Gabriel).** Optional docs/workflow PR after approval.

## Approach

1. **Revalidate the current `develop` protection state first** (read-only GET, admin-capable account) and compare with the inventory.
2. Freeze the required-check name list from current `e2e-qa.yml` jobs.
3. Prepare the exact checklist + read-only verification (see `spec.md`); Gabriel enables: Require PR, required checks, keep force-push off; `enforce_admins` stays `false`. **Open for Gabriel:** `strict` (PO recommends ON) and approvals (PO recommends 0).
4. Expand `docs/QA.md` with flake/re-run playbook, protection checklist and the admin-bypass note.
5. Re-run the read-only verification after Gabriel’s changes; verify with a throwaway failing PR (close without merge).
6. No `next build` job: the Vercel preview stays the build gate.

## Components

| Area | Change |
|------|--------|
| GitHub settings | Manual on `develop`, by Gabriel (PO answer) |
| Workflows | None (no `next build` job; preview is the gate) |
| Verification | Read-only `gh api` GET (optionally a small script that prints PASS/FAIL per setting; no secrets, no writes) |
| Docs | `docs/QA.md` |
| DB / UI | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Job rename orphans required checks | Doc rename procedure; update settings same PR |
| Strict mode merge friction | Rebase/update branch; acceptable |
| Admin bypass | `enforce_admins` stays `false` (PO); documented in `docs/QA.md` |
| Stale protection inventory | Revalidate first, before writing the checklist |

## Test plan

- API readback of protection settings.
- Manual merge-button check on failing PR.

## Rollout

- Gabriel applies settings → docs PR → mark Built. No migration. No new secrets.
