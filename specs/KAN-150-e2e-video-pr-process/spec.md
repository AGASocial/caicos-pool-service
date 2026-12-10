# KAN-150 — E2E video / PR media process (rescoped from “MP4 in every PR”)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-150 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) E2E; historical `e2e-media` branch usage in Built specs |
| **Status** | PO-reviewed — pending Gabriel's approval for code |
| **PR** | _(docs-only on this branch — **do not** open a product PR to develop for this docs workstream)_ |

> **PO review (Cadenza), 2026-12-10:** questions 1–5 answered (see *Preguntas* below and `decisions.md` ADR-004..008). **Gabriel himself decided to RESCOPE** this ticket (not close it); the old “rescope or close” question is removed. Gabriel still approves `spec.md` before code.
>
> Privacy: no customer data. No secrets.
>
> **Policy change:** this ticket was written under the old rule (“every feature PR embeds an MP4 via the bot’s browser”). The **current** rule supersedes that. KAN-150 is **rescoped** to the process below.

**Docs-only.** No migrations. No new admin menu items. `docs/QA.md` is updated to the new rule **in this same branch**.

## What exists today / why the old ticket is stale

| Old KAN-150 assumption | Current reality |
|------------------------|-----------------|
| Every feature PR to `develop` must embed an MP4 inline on github.com | **Large features only** record video |
| Bot browser must be GitHub-logged-in to embed MP4 | Recording is done on the **Mac** with `PLAYWRIGHT_VIDEO=on`, files on **`/Volumes/extension`**; **`gh` cannot attach a video to a PR**, so the file is published via the `e2e-media` branch or `gh release upload` (see *Flujo*) |
| PRs #28–#31 used GIF + link to `e2e-media` as a stopgap | Acceptable pattern for small PRs: **screenshots + CI comment**; MP4 not required |
| Inline MP4 playback in PR body as DoD | Not required for small PRs; large features link a published video that is verified to play on github.com |

`playwright.config.ts` already: `video: process.env.PLAYWRIGHT_VIDEO === 'on' ? 'on' : 'off'` (CI default off).

## Análisis UX previo

N/A for product UI — process/docs for contributors. No admin-portal screens or menu items.

### Usuario y momento

N/A product user. Actor: engineer opening a feature PR.

### Job story

When I open a large feature PR, I want a short E2E recording linked from the PR without fighting GitHub’s inline-MP4/browser-login constraints, so reviewers can see the flow; when the PR is small, screenshots + CI are enough.

### Flujo (new process)

**Small PR** (the default)

1. Playwright locally and/or CI.
2. Attach/key screenshots (375/1280 as relevant).
3. Rely on E2E QA PR comment + artifacts.
4. **No video.**

**Large feature PR** (definition in question 2)

1. On the Mac: `PLAYWRIGHT_VIDEO=on` against Development (never prod); QA/throwaway tenants only; Stripe test mode if billing.
2. Save the video under `/Volumes/extension/…` (not the full internal disk).
3. **Publish it** — `gh` cannot attach a video to a PR, so use one of:
   - **(a)** commit the file to the **`e2e-media`** branch and **link it from the PR**; or
   - **(b)** upload it with **`gh release upload`** and link the asset from the PR.
4. **Verify it plays on github.com** (open the link while signed in and in a private window as needed) before requesting review.
5. **Never put videos on code branches** (feature branches, `develop`, `main`).
6. **Never record video in CI.** CI keeps `video: off`.
7. Do **not** require bot-browser GitHub sign-in for inline `<video>` embedding.

### Dónde vive en la navegación

- **No product navigation / no menu item.** Docs: `docs/QA.md` (+ contributor notes in `specs/README.md` if needed).

### Wireframe (texto)

N/A product UI.

```
Small PR:  [screenshots] + [CI E2E comment]                 (no video)
Large PR:  PLAYWRIGHT_VIDEO=on (Mac) → /Volumes/extension/*.webm|mp4
           → e2e-media branch commit  OR  gh release upload
           → link from PR → verify it plays on github.com
Never:     video on a code branch · video in CI
```

### Estados: vacío / carga / error

| State | Process behavior |
|-------|------------------|
| **Empty** (no video on small PR) | OK. |
| **Missing video on large PR** | Request recording per checklist before merge. |
| **Video link does not play on github.com** | Not done — fix the upload/link before review. |
| **Error** (disk full) | Use `/Volumes/extension`; never fill internal disk. |
| **Error** (prod URL) | Abort — Development only. |
| **Video found on a code branch** | Remove it from the branch; publish via `e2e-media` or a release asset instead. |

### Copy (en / es)

N/A product copy. Doc section in English (repo QA docs).

### ¿Lo puede hacer el agente de operaciones?

No.

### Criterios UX

- **AC-UX-1…5:** N/A, no UI.

## Problem

KAN-150’s original DoD (bot GitHub login + inline MP4 on every feature PR) is obsolete and expensive, and the assumed `gh` upload-to-PR path does not exist. Leaving it as written misleads contributors into the old bot-browser path. The repo needs the rescoped, accurate process written down.

## Scope

### In scope (rescoped)

- Replace the DoD with the **large-feature-only** Mac + `PLAYWRIGHT_VIDEO=on` + `/Volumes/extension` flow, published via the **`e2e-media` branch** or **`gh release upload`**, linked from the PR, and **verified to play on github.com**.
- Define **small vs large** (question 2) and who decides.
- Update `docs/QA.md` (**done in this branch**) and any contributor checklist still saying “MP4 every PR”.
- Explicitly retire “bot browser must be logged into GitHub to embed MP4” as a dependency.
- State: never videos on code branches; never video in CI.

### Non-goals

- Retrofitting old PRs, including #28–#31 (question 4).
- Requiring CI to record video (stays off — secrets/size).
- Product UI; migrations; new secrets; admin menu items.
- Running E2E against production.

## Requirements

1. Document **small vs large** PR media expectations. **Large** = new user flows across several screens, billing, or navigation. **Not large** = copy, docs, tests, and single-endpoint fixes. **The PO decides when assigning; if in doubt, it’s small.**
2. Large-feature recording: Mac, `PLAYWRIGHT_VIDEO=on`, Development only, QA tenants, output on `/Volumes/extension`.
3. Publishing: `gh` cannot attach a video to a PR. Commit the file to the **`e2e-media`** branch and link it from the PR, **or** upload it with **`gh release upload`**. **Verify it plays on github.com.** **Never videos on code branches.**
4. Small PRs: screenshots + CI comment sufficient; no video.
5. **Never video in CI** (`PLAYWRIGHT_VIDEO` is not set in `e2e-qa.yml`).
6. Remove/avoid process docs that mandate bot-browser GitHub login for media.
7. **Old PRs are not retrofitted.**

## Acceptance criteria

- **AC-1:** `docs/QA.md` states the new rule: video only for large features; Mac; `PLAYWRIGHT_VIDEO=on`; `/Volumes/extension`; publish via `e2e-media` branch or `gh release upload` (not “gh upload to the PR”); verify it plays on github.com; never videos on code branches; never video in CI; small PRs need screenshots + CI only. **(Done in this branch.)**
- **AC-2:** No remaining contributor doc in-repo requires bot-browser GitHub sign-in to “embed MP4 in every PR.”
- **AC-3:** KAN-150 is **rescoped** (Gabriel’s decision), not closed. Jira status/description updated by Gabriel (this branch does not edit Jira).
- **AC-4:** One dry-run on a large feature documents the commands used (paths on `/Volumes/extension`, the chosen publish option, and that the link played on github.com; no secrets).
- **AC-5:** No product menu items; no migration; E2E never defaults to production.
- **AC-6:** The docs define “large” exactly as in requirement 1 and say the PO decides when assigning, defaulting to small when in doubt.
- **AC-7:** The docs state that old PRs are not retrofitted and that CI never records video.
- **AC-UX-1…5:** N/A, no UI.

## Data model & API

- N/A.

## Costs

- $0. Avoids wasted time on bot login and huge CI videos. `gh release upload` / `e2e-media` use existing GitHub storage.

## Edge cases

- Internal disk full → always external volume for recordings.
- Billing videos: Stripe test mode only; record the login in an unrecorded context or trim it; never show passwords.
- Public repo: no customer data in videos/screenshots.
- Large video files on `e2e-media` grow the repo — prefer short clips; use a release asset if the file is big.
- Video committed by mistake to a code branch → remove it and publish through the allowed path.

## Preguntas — respondidas por el PO

> Answered by **PO (Cadenza), 2026-12-10**. Recorded as ADR-004..008 in `decisions.md`. None stays open for Gabriel; he still approves `spec.md` before code.

1. **Rescope KAN-150 to the new process, or close it as obsolete?** — **Answered.**
   **PO answer:** Rescoped, as Gabriel decided (he chose to rescope, not close). The rescope-or-close question is removed from this spec. (AC-3)

2. **What counts as a “large feature” (needs video)?** — **Answered.**
   **PO answer:** “Large” means new user flows across several screens, billing, or navigation. Copy, docs, tests and single-endpoint fixes don’t count. The PO decides when assigning; if in doubt, it’s small. (AC-6)

3. **Storage / publishing: how does the video reach the PR?** — **Answered.**
   **PO answer:** `gh` cannot attach a video to a PR. Commit the file to the `e2e-media` branch and link it from the PR, or upload it with `gh release upload`. Verify it plays on github.com. Never videos on code branches. (AC-1, AC-4)

4. **Should old open PRs be retrofitted with the new process?** — **Answered.**
   **PO answer:** Old PRs are not retrofitted. (AC-7)

5. **CI `PLAYWRIGHT_VIDEO` ever on?** — **Answered.**
   **PO answer:** Never video in CI. (AC-7)

## AC → test traceability

| AC | Verification |
|----|----------------|
| AC-1 | Docs diff review (`docs/QA.md`, this branch) |
| AC-2 | Repo grep for obsolete “MP4 every PR / bot login” instructions |
| AC-3 | Gabriel’s rescope decision (Jira updated by Gabriel) |
| AC-4 | Dry-run notes in As built (commands, paths, link plays on github.com) |
| AC-5 | Review |
| AC-6 | `docs/QA.md` “large” definition matches requirement 1 |
| AC-7 | `docs/QA.md` text + `e2e-qa.yml` has no `PLAYWRIGHT_VIDEO` |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-150
- **Notes / deltas from this spec:** …
