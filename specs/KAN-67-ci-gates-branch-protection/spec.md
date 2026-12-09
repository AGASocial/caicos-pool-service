# KAN-67 — QA: CI gates and branch protection on `develop`

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-67 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) E2E workflow; [KAN-69](https://agasocial.atlassian.net/browse/KAN-69) bypass secret |
| **Status** | Proposed |
| **PR** | _(docs-only on this branch; GitHub settings are manual)_ |

> Privacy: no customer data. No secrets in this file.

**Docs-only on this branch.** Turning on GitHub branch-protection toggles is a **Gabriel (or admin) console action**, not something CI can merge for itself.

## What exists today (inventory, checked via GitHub API + workflows)

| Piece | Today | Gap |
|-------|-------|-----|
| **Workflows** | `ci.yml` (admin-portal lint/tsc/unit; technician soft-fail); `e2e-qa.yml` (lint matrix, unit, wait preview, E2E, `E2E QA Status`) | No dedicated “admin-portal `next build`” job — build is validated by **Vercel preview** succeeding before E2E |
| **Required checks on `develop`** | `Lint & Type Check (admin-portal)`, `Lint & Type Check (technician-app)`, `Unit Tests`, `E2E Tests`, `E2E QA Status` | Matches `docs/QA.md` list |
| **Require PR before merge** | **Not enabled** (`required_pull_request_reviews` absent) | Jira: PR required, no direct push |
| **Require branch up to date** | **`strict: false`** | Jira: branch updated before merge |
| **Force push** | Disabled | OK |
| **Enforce admins** | `false` | Optional tighten (question) |
| **Docs** | `docs/QA.md` lists required checks | Expand: re-run instructions, flake playbook, up-to-date/PR rules |

## Análisis UX previo

N/A, no UI — GitHub/process only. No admin-portal menu items.

### Usuario y momento

N/A (maintainers merging to `develop`).

### Job story

When I merge to `develop`, I want required CI green on an up-to-date PR so broken lint/tests/E2E cannot land silently.

### Flujo

1. Open PR → `develop`.
2. Checks run (`e2e-qa.yml` + any `ci.yml` jobs).
3. Merge blocked until required contexts are green and (after this ticket) branch is up to date; PR required (no direct push).
4. On flake: re-run failed jobs per docs; do not remove the required check.

### Dónde vive en la navegación

- **No product navigation.** GitHub → Settings → Branches → `develop`. Repo docs in `docs/QA.md`.

### Wireframe (texto)

N/A product UI.

```
GitHub branch protection (develop)
  [x] Require PR
  [x] Require status checks (list below)
  [x] Require branch up to date (strict)
  [ ] Allow force push (off)
```

### Estados: vacío / carga / error

| State | Behavior |
|-------|----------|
| **Checks pending** | Merge blocked. |
| **Check failed** | Merge blocked; author re-runs or fixes. |
| **Flake** | Re-run job; document max retries; escalate if persistent. |
| **Skipped required job** | Must not count as pass — already why `e2e-tests` uses `if: always()` + fail-if-upstream-failed. |

### Copy (en / es)

N/A product copy. Docs in English (repo convention for QA.md).

### ¿Lo puede hacer el agente de operaciones?

No.

### Criterios UX

- **AC-UX-1…5:** N/A, no UI.

## Problem

`develop` already requires several E2E workflow status checks, but protection is incomplete vs Jira: **PRs are not required**, and **“up to date before merge” is off**. Flake / re-run guidance is thin. Without closing those gaps, a failed mental model (“protection is done”) can still allow direct pushes or merging stale branches.

## Scope

### In scope

- Document the canonical required-check list for `develop`.
- Specify GitHub branch protection settings to enable: PR required, required checks, strict up-to-date, no force push, no direct push.
- Document how to re-run checks and handle flakes.
- Clarify how “admin-portal build” is gated (Vercel preview / optional explicit `next build` job — see questions).
- Optional tiny workflow/doc PR if check **names** must change for clarity.

### Non-goals

- Product UI / menu items.
- Migrations / secrets values.
- Making technician-app lint/tsc blocking if Gabriel wants them soft (today soft in `ci.yml` but hard via e2e matrix names).
- Changing E2E allowlist (KAN-65).
- Opening a PR to merge this docs branch into develop as part of “enabling” settings (settings are console).

## Requirements

1. **Required checks (proposed canonical list)** — keep unless Gabriel renames:
   - `Lint & Type Check (admin-portal)`
   - `Lint & Type Check (technician-app)`
   - `Unit Tests`
   - `E2E Tests`
   - `E2E QA Status`
2. **Admin-portal build:** either (A) treat successful Vercel preview (wait job) as the build gate, or (B) add an explicit `next build` GitHub job and require it — Gabriel chooses.
3. **Branch protection:** require PR to merge; require the status checks above; **strict** = require branch up to date; disallow force pushes; disallow deletions as today.
4. **Docs:** `docs/QA.md` (or `docs/CI.md`) — list checks, screenshots/steps for settings, flake playbook (re-run failed jobs up to N; file issue if >N; never delete required check to unblock).
5. **Verify:** a PR with a deliberately failing check cannot be merged; document the experiment (no need to leave it open).

## Acceptance criteria

- **AC-1:** A PR to `develop` with any required check failed cannot be merged via GitHub UI.
- **AC-2:** Direct pushes to `develop` are blocked for non-exempt roles (PR required).
- **AC-3:** “Require status checks to pass” includes the documented list; names match workflow job names exactly.
- **AC-4:** “Require branch to be up to date before merging” is **on** (`strict: true`), unless Gabriel explicitly rejects (question 2).
- **AC-5:** Repo docs list required checks + how to re-run + flake handling.
- **AC-6:** Admin-portal build is gated per ADR (preview and/or explicit `next build`).
- **AC-7:** No new product menu items; no migrations; no secrets printed.
- **AC-UX-1…5:** N/A, no UI.

## Data model & API

- N/A (GitHub settings + workflows/docs only).

## Costs

- $0. Possible slight merge friction from `strict: true` (more rebase/merge from develop).

## Edge cases

- Renaming a GitHub Actions job breaks required checks until settings updated — document rename procedure.
- `enforce_admins`: if false, admins can bypass; decide consciously.
- Soft-fail technician steps in `ci.yml` vs hard fail in `e2e-qa.yml` matrix — do not duplicate conflicting expectations in docs.

## Preguntas para Gabriel

1. **Admin-portal build gate:** rely on Vercel preview (current) or add required `next build` job in GHA?
   **Recommendation:** **Rely on Vercel preview** (already blocks E2E). Avoid duplicate 2–5 min builds unless preview skips often.

2. **Turn on `strict` (branch up to date)?**
   **Recommendation:** **Yes** — matches Jira and prevents merging stale green checks.

3. **Require PR reviews (approvals) or only require PR existence + checks?**
   **Recommendation:** **PR required + checks**; approvals optional while solo/small team (0 approvals) unless you want 1 self-merge discipline via rulesets.

4. **`enforce_admins: true`?**
   **Recommendation:** **Yes** eventually so admin bypass cannot skip E2E; enable after confirming emergency break-glass process.

5. **Who clicks GitHub settings?**
   **Recommendation:** **Gabriel only** (org admin). Spec/PR can update docs; settings are manual. This docs branch does not need to merge for settings to change.

## AC → test traceability

| AC | Verification |
|----|----------------|
| AC-1 | Manual: PR with failed `E2E QA Status` → Merge disabled |
| AC-2 | Manual: push to `develop` rejected / PR required |
| AC-3 | `gh api …/protection` contexts match docs |
| AC-4 | API `strict: true` |
| AC-5 | `docs/QA.md` section |
| AC-6 | Preview wait job or new build job in workflow |
| AC-7 | Review |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-67
- **Notes / deltas from this spec:** …
