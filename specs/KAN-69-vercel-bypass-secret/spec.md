# KAN-69 — QA: Vercel Protection Bypass for Automation secret (E2E)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-69 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) E2E; [KAN-67](https://agasocial.atlassian.net/browse/KAN-67) gates |
| **Status** | Proposed |
| **PR** | _(docs-only on this branch)_ |

> Privacy: no customer data.
>
> **Never print secret values** in specs, logs, PR bodies, or chat. Env var **name** only: `VERCEL_AUTOMATION_BYPASS_SECRET`.

**Docs-only on this branch.** Creating/rotating the secret in Vercel and GitHub is **Gabriel-only**.

## What exists today (inventory, `origin/develop`)

| Piece | Today | Gap |
|-------|-------|-----|
| **GitHub Secret** | `VERCEL_AUTOMATION_BYPASS_SECRET` **exists** on `AGASocial/caicos-pool-service` (name confirmed via `gh secret list`; value never read) | Confirm Vercel project note/label still matches; rotation/revocation runbook incomplete |
| **Playwright** | `playwright.config.ts` sends `x-vercel-protection-bypass` + `x-vercel-set-bypass-cookie: true` when env set | OK |
| **Workflow** | `e2e-qa.yml` passes secret to wait-for-vercel + Playwright; billing specs avoid sending bypass to Stripe origins | OK |
| **Docs** | `docs/QA.md` explains how to generate/store | Add **rotation / revocation** procedure and “never log” rules |
| **Production Vercel env** | N/A for this secret (Deployment Protection automation bypass lives in Vercel project protection settings + GH Actions) | Gabriel owns any Vercel console changes |

## Análisis UX previo

N/A, no UI — secrets and CI headers only. No admin menu items.

### Usuario y momento

N/A (CI / Gabriel rotating secrets).

### Job story

When E2E hits a protected Vercel preview, I want a bypass secret so Playwright can load the app without interactive Vercel login, without ever exposing the secret.

### Flujo

1. Gabriel creates/rotates Automation Bypass in Vercel (`cadenza.app` project) with note “QA automation (Playwright E2E)”.
2. Same value stored as GitHub Actions secret `VERCEL_AUTOMATION_BYPASS_SECRET`.
3. CI / Playwright sends header on **app** requests only.
4. On rotate: update Vercel → update GitHub → re-run E2E → revoke old if Vercel keeps history.

### Dónde vive en la navegación

- **No product UI / no menu.** Vercel dashboard + GitHub Secrets + Playwright config.

### Wireframe (texto)

N/A.

```
Vercel Protection Bypass ──► GitHub Secret (name only in docs)
         │
         ▼
Playwright extraHTTPHeaders / wait-for-vercel
```

### Estados: vacío / carga / error

| State | Behavior |
|-------|----------|
| **Missing secret** | Preview returns Vercel auth wall; E2E fails (must not skip-as-green). |
| **Wrong secret** | Same failure. |
| **Present** | Preview HTML loads; tests proceed. |

### Copy (en / es)

N/A.

### ¿Lo puede hacer el agente de operaciones?

No.

### Criterios UX

- **AC-UX-1…5:** N/A, no UI.

## Problem

Protected previews need a bypass for automation. Wiring already exists and the GitHub secret name is present; the ticket still needs an explicit **rotation/revocation** runbook, confirmation the Vercel-side secret is labeled for QA, and a hard rule that the value never appears in logs, artifacts, or the repo.

## Scope

### In scope

- Confirm Vercel Automation Bypass exists for the Cadenza project (Gabriel).
- Confirm GitHub secret name `VERCEL_AUTOMATION_BYPASS_SECRET` (already listed).
- Keep Playwright + workflow header usage.
- Document creation, rotation, revocation, and leak response.
- Verify E2E can reach a protected preview without Vercel login UI.

### Non-goals

- Printing or committing the secret value.
- Changing production app env vars beyond Gabriel’s process.
- Migrations; menu items; Stripe.
- Replacing Deployment Protection (keep protection on).

## Requirements

1. Secret exists in Vercel Protection Bypass for Automation; note mentions QA/Playwright.
2. Same secret in GitHub Actions as `VERCEL_AUTOMATION_BYPASS_SECRET`.
3. Playwright and `wait-for-vercel-preview` consume it via header(s) documented by Vercel.
4. Docs: rotate (generate new → update GH → verify E2E → invalidate old), revoke (delete GH secret + Vercel bypass), leak response (rotate immediately, scrub logs if needed).
5. CI artifact secret scan remains; never echo the bypass value in workflow steps.
6. Do not send bypass headers to third-party origins (Stripe Checkout).

## Acceptance criteria

- **AC-1:** E2E against a protected preview succeeds without interactive Vercel login when the secret is configured.
- **AC-2:** Secret value never appears in repo files, workflow logs, Playwright reports, or chat.
- **AC-3:** `docs/QA.md` (or `docs/SECRETS.md`) includes rotation and revocation steps (names only).
- **AC-4:** GitHub secret name `VERCEL_AUTOMATION_BYPASS_SECRET` is the single documented Actions name.
- **AC-5:** No new admin menu; no migration; production Vercel app env changes only by Gabriel if ever needed.
- **AC-UX-1…5:** N/A, no UI.

## Data model & API

- N/A.

## Costs

- $0 (Vercel protection feature already in use).

## Edge cases

- Local runs against localhost do not need the secret.
- Local runs against a protected preview URL do.
- Rotating without updating GitHub breaks all PR E2E until fixed.

## Preguntas para Gabriel

1. **Is the Vercel-side bypass still valid and labeled for QA Playwright?**
   **Recommendation:** Confirm in Vercel UI; rotate if age/unknown provenance.

2. **Scheduled rotation cadence?**
   **Recommendation:** Rotate on leak suspicion or annually; document ad hoc rotate anytime.

3. **Separate bypass for production Deployment Protection vs previews?**
   **Recommendation:** Keep **one** automation bypass for previews/QA; do not weaken prod auth beyond current protection settings you already chose.

4. **Can this ticket close as “docs + verify” given wiring exists?**
   **Recommendation:** **Yes**, after you confirm Vercel side + rotation docs land.

5. **Who may read the secret value?**
   **Recommendation:** **Gabriel only**; agents/CI use GitHub Secrets injection without printing.

## AC → test traceability

| AC | Verification |
|----|----------------|
| AC-1 | Green `e2e-qa.yml` on a PR (preview protected) |
| AC-2 | Artifact secret scan + code review (no echo) |
| AC-3 | Docs section |
| AC-4 | `gh secret list` shows name only |
| AC-5 | Review |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-69
- **Notes / deltas from this spec:** …
