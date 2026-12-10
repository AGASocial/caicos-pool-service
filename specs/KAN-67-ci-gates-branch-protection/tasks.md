# KAN-67 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-67

> Status: **PO-reviewed — pending Gabriel's approval for code.** Docs-only on this branch. Branch protection clicks are Gabriel’s.

## Docs (this branch)

- [x] Inventory workflows + live `develop` protection API (`strict: false`, no PR reviews rule)
- [x] Spec / plan / decisions / tasks
- [x] PO answers recorded for questions 1, 4, 5 (ADR-005, 008, 009); PO recommendations recorded for 2, 3 (ADR-006, 007)
- [ ] **Gabriel decides question 2** (`strict`; PO recommends ON)
- [ ] **Gabriel decides question 3** (approvals; PO recommends 0)
- [ ] **Gabriel approves `spec.md`** (final go for code)

## Implementation (only after approval)

- [ ] Mac: revalidate current `develop` protection state first (read-only GET)
- [ ] Mac: prepare exact checklist + read-only API verification for Gabriel
- [ ] Gabriel: apply the checklist on `develop` (Require PR + required checks; `strict` and approvals per his answers to 2 and 3)
- [ ] `enforce_admins` stays `false`; document the admin-bypass consequence
- [ ] Update `docs/QA.md` (check list, flake/re-run, rename procedure)
- [ ] No `next build` job (Vercel preview is the build gate)
- [ ] Mac: re-run read-only verification after Gabriel’s changes; verify failing PR cannot merge
- [ ] Fill As built; set Built
- [ ] No migration; no menu items; no secrets in repo
