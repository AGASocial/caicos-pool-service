# KAN-67 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-67

> Status: **Proposed — awaiting Gabriel's approval.** Docs-only on this branch. Branch protection clicks are Gabriel’s.

## Docs (this branch)

- [x] Inventory workflows + live `develop` protection API (`strict: false`, no PR reviews rule)
- [x] Spec / plan / decisions / tasks
- [ ] **Gabriel approves `spec.md`** (questions 1–5)

## Implementation (only after approval)

- [ ] Gabriel: enable Require PR + required checks + strict up-to-date on `develop`
- [ ] Optional: `enforce_admins` per question 4
- [ ] Update `docs/QA.md` (check list, flake/re-run, rename procedure)
- [ ] Optional: explicit `next build` job only if Gabriel picks that ADR
- [ ] Verify failing PR cannot merge; API readback `strict: true`
- [ ] Fill As built; set Built
- [ ] No migration; no menu items; no secrets in repo
