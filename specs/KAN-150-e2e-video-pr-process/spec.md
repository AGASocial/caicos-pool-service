# KAN-150 — E2E video / PR media process (rescope from “MP4 in every PR”)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-150 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) E2E; historical `e2e-media` branch usage in Built specs |
| **Status** | Proposed |
| **PR** | _(docs-only on this branch — **do not** open a product PR to develop for this docs workstream)_ |

> Privacy: no customer data. No secrets.
>
> **Policy change:** this ticket was written under the old rule (“every feature PR embeds an MP4 via the bot’s browser”). The **current** rule supersedes that. This spec reframes KAN-150 and asks Gabriel whether to **rescope** or **close**.

**Docs-only.** No migrations. No new admin menu items.

## What exists today / why the old ticket is stale

| Old KAN-150 assumption | Current reality |
|------------------------|-----------------|
| Every feature PR to `develop` must embed an MP4 inline on github.com | **Large features only** record video |
| Bot browser must be GitHub-logged-in (`request_box_help` / sign-in) to embed MP4 | Recording is done by **cursor-agent on the Mac** with `PLAYWRIGHT_VIDEO=on`, files on **`/Volumes/extension`**, uploaded with **`gh`** |
| PRs #28–#31 used GIF + link to `e2e-media` as a stopgap | Acceptable pattern for small PRs: **screenshots + CI comment**; MP4 optional/not required |
| Inline MP4 playback in PR body as DoD | Not required for small PRs; large features attach/upload media via `gh` without depending on bot browser login |

`playwright.config.ts` already: `video: process.env.PLAYWRIGHT_VIDEO === 'on' ? 'on' : 'off'` (CI default off).

## Análisis UX previo

N/A for product UI — process/docs for contributors. No admin-portal screens or menu items.

### Usuario y momento

N/A product user. Actor: engineer (or agent on the Mac) opening a feature PR.

### Job story

When I open a large feature PR, I want a short E2E recording available on the PR without fighting GitHub’s inline-MP4/browser-login constraints, so reviewers can see the flow; when the PR is small, screenshots + CI are enough.

### Flujo (proposed new process)

**Small PR**

1. Playwright locally and/or CI.
2. Attach/key screenshots (375/1280 as relevant).
3. Rely on E2E QA PR comment + artifacts.
4. **No MP4 required.**

**Large feature PR**

1. On the Mac: `PLAYWRIGHT_VIDEO=on` against Development (never prod); QA/throwaway tenants only; Stripe test mode if billing.
2. Save video under `/Volumes/extension/…` (not the full internal disk).
3. Upload to the PR with `gh` (asset, comment, or agreed `e2e-media` path — see questions).
4. PR body links the video; GIF optional only if useful and short.
5. Do **not** require bot-browser GitHub sign-in for inline `<video>` embedding.

### Dónde vive en la navegación

- **No product navigation / no menu item.** Docs: `docs/QA.md` (+ contributor notes in `specs/README.md` if needed).

### Wireframe (texto)

N/A product UI.

```
Small PR:  [screenshots] + [CI E2E comment]
Large PR:  PLAYWRIGHT_VIDEO=on → /Volumes/extension/*.webm|mp4 → gh upload → PR link
```

### Estados: vacío / carga / error

| State | Process behavior |
|-------|------------------|
| **Empty** (no video on small PR) | OK. |
| **Missing video on large PR** | Block merge / request recording per checklist. |
| **Error** (disk full) | Use `/Volumes/extension`; never fill internal disk. |
| **Error** (prod URL) | Abort — Development only. |

### Copy (en / es)

N/A product copy. Doc section in English (repo QA docs).

### ¿Lo puede hacer el agente de operaciones?

No.

### Criterios UX

- **AC-UX-1…5:** N/A, no UI.

## Problem

KAN-150’s original DoD (bot GitHub login + inline MP4 on every feature PR) is obsolete and expensive. Keeping it open as written misleads agents into the old `e2e-media` + bot-browser path. The repo needs either an updated process ticket or a deliberate close.

## Scope

### In scope (if rescoped)

- Replace DoD with the **large-feature-only** Mac + `PLAYWRIGHT_VIDEO=on` + `/Volumes/extension` + `gh` upload flow.
- Document small vs large criteria (Gabriel decides threshold).
- Update `docs/QA.md` (and any contributor checklist still saying “MP4 every PR”).
- Explicitly retire “bot browser must be logged into GitHub to embed MP4” as a dependency.

### Non-goals

- Re-writing history on old PRs #28–#31 unless Gabriel wants cosmetic updates.
- Requiring CI to record video (stays off by default — secrets/size).
- Product UI; migrations; new secrets; admin menu items.
- Running E2E against production.

## Requirements (rescoped)

1. Document **small vs large** PR media expectations.
2. Large-feature recording: Mac, `PLAYWRIGHT_VIDEO=on`, Development only, QA tenants, output on `/Volumes/extension`, upload via `gh`.
3. Small PRs: screenshots + CI comment sufficient.
4. Remove/avoid process docs that mandate bot-browser GitHub login for media.
5. Optional: keep `e2e-media` branch as a storage/CDN for raw files, but linking from PR via `gh` is enough — no inline embed requirement.

## Acceptance criteria (rescoped)

- **AC-1:** `docs/QA.md` (or equivalent) states the new video rule (large only; Mac; `PLAYWRIGHT_VIDEO`; `/Volumes/extension`; `gh` upload) and that small PRs need screenshots + CI only.
- **AC-2:** No remaining contributor doc in-repo requires bot-browser GitHub sign-in to “embed MP4 in every PR.”
- **AC-3:** Gabriel decides **Rescope and keep** vs **Close as obsolete** (question 1); Jira status updated by Gabriel (this branch does not edit Jira).
- **AC-4:** If kept open, one dry-run on a large feature documents the commands used (paths on `/Volumes/extension`, no secrets).
- **AC-5:** No product menu items; no migration; E2E never defaults to production.
- **AC-UX-1…5:** N/A, no UI.

### If Gabriel chooses Close

- AC-1 still recommended (document the new rule somewhere) so agents do not revive the old process.
- AC-3 = closed with pointer to `docs/QA.md`.

## Data model & API

- N/A.

## Costs

- $0. Avoids wasted time on bot login and huge CI videos.

## Edge cases

- Internal disk full → always external volume for recordings.
- Billing videos: Stripe test mode only; trim login/password from public recordings when possible.
- Public repo: no customer data in videos/screenshots.

## Preguntas para Gabriel

1. **Rescope KAN-150 to the new process, or close it as obsolete?**
   **Recommendation:** **Close** after a short `docs/QA.md` update that records the new rule — OR **rescope** if you want a tracked ticket until the doc lands. Do not keep the old bot-browser DoD.

2. **What counts as a “large feature” (needs MP4)?**
   **Recommendation:** New user-visible flows spanning multiple screens / billing / navigation IA — not copy tweaks, not pure docs, not single-endpoint fixes. Authors ask if unsure.

3. **Storage: `e2e-media` branch vs GitHub release/PR assets only?**
   **Recommendation:** Prefer **`gh` PR upload / comment link** from `/Volumes/extension`; keep `e2e-media` optional for durable raw URLs.

4. **Should old open PRs be retrofitted with the new process?**
   **Recommendation:** **No** unless still open and large; otherwise leave historical GIF+link.

5. **CI `PLAYWRIGHT_VIDEO` ever on?**
   **Recommendation:** **No** by default (size + secret risk in traces). Local Mac only for large features.

## AC → test traceability

| AC | Verification |
|----|----------------|
| AC-1 | Docs diff review |
| AC-2 | Repo grep for obsolete “MP4 every PR / bot login” instructions |
| AC-3 | Gabriel decision (Jira by Gabriel) |
| AC-4 | Dry-run notes in As built if ticket kept |
| AC-5 | Review |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-150
- **Notes / deltas from this spec:** …
