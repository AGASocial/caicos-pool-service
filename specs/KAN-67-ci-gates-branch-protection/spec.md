# KAN-67 — QA: CI gates and branch protection on `develop`

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-67 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) E2E workflow; [KAN-69](https://agasocial.atlassian.net/browse/KAN-69) bypass secret |
| **Status** | PO-reviewed — pending Gabriel's approval for code |
| **PR** | _(docs-only on this branch; GitHub settings are manual)_ |

> **PO review (Cadenza), 2026-12-10:** questions 1, 4, 5 answered by the PO; **questions 2 and 3 stay open — Gabriel decides** (PO recommendation written next to each). See *Preguntas* below and `decisions.md` ADR-005..009.
>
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
- Clarify how “admin-portal build” is gated: **the Vercel preview is the build gate; no `next build` job is added** (PO, question 1).
- Prepare, for Gabriel, an **exact checklist** of the GitHub clicks and a **read-only API verification** (question 5); **revalidate the current protection state first** (see *Checklist* below).
- Optional tiny workflow/doc PR if check **names** must change for clarity.

### Non-goals

- Product UI / menu items.
- Migrations / secrets values.
- Adding a `next build` job to GitHub Actions.
- Turning on `enforce_admins` (stays `false`, question 4).
- The Mac (or any agent) changing GitHub settings: Gabriel does the clicks.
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
2. **Admin-portal build:** the successful Vercel preview (wait job) is the build gate. **No `next build` job is added** (PO, question 1).
3. **Branch protection:** require PR to merge; require the status checks above; disallow force pushes; disallow deletions as today. Two settings **stay open for Gabriel**: **strict** (require branch up to date — PO recommends ON, question 2) and **required approvals** (PO recommends PR + checks with 0 approvals, question 3). `enforce_admins` stays `false` (PO, question 4).
4. **Docs:** `docs/QA.md` (or `docs/CI.md`) — list checks, screenshots/steps for settings, flake playbook (re-run failed jobs up to N; file issue if >N; never delete required check to unblock).
5. **Verify:** a PR with a deliberately failing check cannot be merged; document the experiment (no need to leave it open).
6. **Who and how (PO, question 5):** Gabriel does the clicks in GitHub. The Mac prepares an exact checklist and a **read-only** API verification (GET only; no secrets printed), and **revalidates the current protection state before writing the checklist**, because the state may have changed since this inventory.

## Acceptance criteria

- **AC-1:** A PR to `develop` with any required check failed cannot be merged via GitHub UI by non-admin roles. (With `enforce_admins: false` an admin can still bypass; accepted by the PO, question 4.)
- **AC-2:** Direct pushes to `develop` are blocked for non-exempt roles (PR required). Admins stay exempt because `enforce_admins` is `false`.
- **AC-3:** “Require status checks to pass” includes the documented list; names match workflow job names exactly.
- **AC-4:** **Open (Gabriel, question 2).** If Gabriel accepts the PO recommendation, “Require branch to be up to date before merging” is **on** (`strict: true`); if he rejects it, the docs record `strict: false` explicitly.
- **AC-5:** Repo docs list required checks + how to re-run + flake handling.
- **AC-6:** Admin-portal build is gated by the Vercel preview (wait job); no `next build` job exists or is required.
- **AC-7:** No new product menu items; no migrations; no secrets printed.
- **AC-8:** The required-approvals count is whatever Gabriel decides (question 3, **open**); PO recommendation is PR required + checks with **0 approvals**.
- **AC-9:** `enforce_admins` remains `false` and `docs/QA.md` says so, including the admin-bypass consequence.
- **AC-10:** The checklist and read-only verification exist (below / `docs/QA.md`), were written **after revalidating the current protection state**, and the verification issues GET requests only and prints no secrets. Gabriel performs the changes.
- **AC-UX-1…5:** N/A, no UI.

## Data model & API

- N/A (GitHub settings + workflows/docs only).

## Costs

- $0. Possible slight merge friction from `strict: true` (more rebase/merge from develop).

## Edge cases

- Renaming a GitHub Actions job breaks required checks until settings updated — document rename procedure.
- `enforce_admins`: **stays `false`** (PO). Admins can bypass; this is a conscious, documented choice.
- Soft-fail technician steps in `ci.yml` vs hard fail in `e2e-qa.yml` matrix — do not duplicate conflicting expectations in docs.

## Checklist for Gabriel (draft; revalidate first)

> **Before using this list, revalidate the live state** with the read-only call below. The inventory above is a snapshot and the state may have changed. This needs an account with admin read access to the repo’s branch settings; a read-only account gets 404.

**GitHub → repo → Settings → Branches → rule for `develop`** (classic branch protection; if the repo uses Rulesets, apply the same settings there):

1. Require a pull request before merging — **ON**. Required approvals: **0** *(open, question 3: Gabriel decides)*.
2. Require status checks to pass before merging — **ON**, with exactly: `Lint & Type Check (admin-portal)`, `Lint & Type Check (technician-app)`, `Unit Tests`, `E2E Tests`, `E2E QA Status`.
3. Require branches to be up to date before merging (`strict`) — **ON** *(open, question 2: PO recommends ON; Gabriel decides)*.
4. Do not allow bypassing the above settings (`enforce_admins`) — **OFF** (PO, question 4).
5. Allow force pushes — **OFF**. Allow deletions — **OFF**.

**Read-only verification** (GET only; prints booleans and check names, never tokens or secrets):

```bash
gh api repos/<owner>/<repo>/branches/develop/protection \
  --jq '{strict: .required_status_checks.strict,
         checks: [.required_status_checks.checks[].context],
         pr_required: (.required_pull_request_reviews != null),
         approvals: .required_pull_request_reviews.required_approving_review_count,
         enforce_admins: .enforce_admins.enabled,
         force_push: .allow_force_pushes.enabled,
         deletions: .allow_deletions.enabled}'
```

Expected after Gabriel’s changes: `pr_required: true`, `approvals: 0` (or his choice), `strict: true` (or his choice), `enforce_admins: false`, `force_push: false`, `deletions: false`, `checks` = the five names above. The Mac records the before/after output in the PR/docs (no secrets).

## Preguntas — respondidas por el PO / abiertas para Gabriel

> Questions 1, 4, 5: **answered by PO (Cadenza), 2026-12-10** (ADR-005, ADR-008, ADR-009). Questions 2, 3: **stay open — Gabriel decides**; the PO recommendation is recorded in ADR-006 / ADR-007 as **Proposed**.

1. **Admin-portal build gate:** rely on Vercel preview or add required `next build` job in GHA? — **Answered.**
   **PO answer:** The build gate is the Vercel preview. No `next build` job is added. (AC-6)

2. **Turn on `strict` (branch up to date)?** — **OPEN — Gabriel decides.**
   **PO recommendation:** strict (ON). Matches Jira and prevents merging stale green checks; cost is occasional rebase/update-branch friction. (AC-4)

3. **Require PR reviews (approvals) or only require PR existence + checks?** — **OPEN — Gabriel decides.**
   **PO recommendation:** PR plus checks only, **0 approvals**. (AC-8)

4. **`enforce_admins: true`?** — **Answered.**
   **PO answer:** `enforce_admins` stays `false`. (AC-9)

5. **Who clicks GitHub settings?** — **Answered.**
   **PO answer:** Gabriel does the clicks. The Mac prepares an exact checklist and a read-only API verification for him, and revalidates the current protection state first. (AC-10)

## AC → test traceability

| AC | Verification |
|----|----------------|
| AC-1 | Manual: PR with failed `E2E QA Status` → Merge disabled |
| AC-2 | Manual: push to `develop` rejected / PR required |
| AC-3 | `gh api …/protection` contexts match docs |
| AC-4 | API `strict` matches Gabriel’s answer to question 2 |
| AC-5 | `docs/QA.md` section |
| AC-6 | Preview wait job in `e2e-qa.yml`; no `next build` job added |
| AC-7 | Review |
| AC-8 | API `required_approving_review_count` matches Gabriel’s answer to question 3 |
| AC-9 | API `enforce_admins.enabled == false`; `docs/QA.md` note |
| AC-10 | Checklist + read-only (GET-only) verification exist; before/after output recorded in the PR |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-67
- **Notes / deltas from this spec:** …
