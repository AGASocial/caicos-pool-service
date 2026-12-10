# KAN-69 — QA: Vercel Protection Bypass for Automation secret (E2E)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-69 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) E2E; [KAN-67](https://agasocial.atlassian.net/browse/KAN-67) gates |
| **Status** | PO-reviewed — pending Gabriel's approval for code |
| **PR** | _(docs-only on this branch)_ |

> **PO review (Cadenza), 2026-12-10:** questions 1–5 answered by the PO (see *Preguntas* below and `decisions.md` ADR-004..008). Gabriel still approves `spec.md` before code, and still performs the Vercel-UI confirmation.
>
> Privacy: no customer data.
>
> **Never print secret values** in specs, logs, PR bodies, or chat. Env var **name** only: `VERCEL_AUTOMATION_BYPASS_SECRET`.

**Docs-only on this branch.** Creating/rotating the secret in Vercel and GitHub is **Gabriel-only**.

## What exists today (inventory, `origin/develop`)

| Piece | Today | Gap |
|-------|-------|-----|
| **GitHub Secret** | `VERCEL_AUTOMATION_BYPASS_SECRET` **exists** on the repository (name confirmed via `gh secret list`; value never read) | **Gabriel confirms in the Vercel UI that the bypass is still valid** (verify only, no rotation); leak-response runbook incomplete |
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

- **Verify only (PO, question 1):** Gabriel confirms in the Vercel UI that the Automation Bypass for the Cadenza project is still valid. **No rotation** as part of this ticket.
- Confirm GitHub secret name `VERCEL_AUTOMATION_BYPASS_SECRET` (already listed).
- Keep Playwright + workflow header usage.
- Document creation, revocation, and the **leak response** (rotation only on a suspected leak — no scheduled rotation).
- Verify E2E can reach a protected preview without Vercel login UI.
- One bypass secret covers previews and QA (PO, question 3).

### Non-goals

- Printing or committing the secret value.
- Changing production app env vars beyond Gabriel’s process.
- Migrations; menu items; Stripe.
- Replacing Deployment Protection (keep protection on).
- Rotating the secret now, or on a schedule.
- A separate bypass for production, or any change to production protection/env (**don’t touch prod**).

## Requirements

1. Secret exists in Vercel Protection Bypass for Automation; note mentions QA/Playwright.
2. Same secret in GitHub Actions as `VERCEL_AUTOMATION_BYPASS_SECRET`.
3. Playwright and `wait-for-vercel-preview` consume it via header(s) documented by Vercel.
4. Docs: **no scheduled rotation.** Rotate **only on a suspected leak**, in this order: **(1) Vercel** (regenerate/replace the bypass), **(2) GitHub** (update `VERCEL_AUTOMATION_BYPASS_SECRET`), **(3) re-run E2E** to confirm. Also document revoke (delete GH secret + Vercel bypass) and leak response (scrub logs/artifacts if needed). **Only Gabriel sees the value; it is never printed.**
5. CI artifact secret scan remains; never echo the bypass value in workflow steps.
6. Do not send bypass headers to third-party origins (Stripe Checkout).
7. **One bypass** for previews and QA. Production Deployment Protection and production env are **not touched** by this ticket.

## Acceptance criteria

- **AC-1:** E2E against a protected preview succeeds without interactive Vercel login when the secret is configured.
- **AC-2:** Secret value never appears in repo files, workflow logs, Playwright reports, or chat.
- **AC-3:** `docs/QA.md` (or `docs/SECRETS.md`) includes rotation and revocation steps (names only).
- **AC-4:** GitHub secret name `VERCEL_AUTOMATION_BYPASS_SECRET` is the single documented Actions name.
- **AC-5:** No new admin menu; no migration; production Vercel app env and production protection are not touched.
- **AC-6:** Gabriel confirms in the Vercel UI that the bypass is still valid (verify only; no rotation performed). The confirmation is recorded in As built **without** the value.
- **AC-7:** Docs state: no scheduled rotation; rotate only on a suspected leak, in the order Vercel → GitHub → re-run E2E; one bypass for previews and QA.
- **AC-8:** Only Gabriel sees the secret value; it never appears in specs, logs, artifacts, PR bodies, Jira, or chat.
- **AC-UX-1…5:** N/A, no UI.

## Data model & API

- N/A.

## Costs

- $0 (Vercel protection feature already in use).

## Edge cases

- Local runs against localhost do not need the secret.
- Local runs against a protected preview URL do.
- Rotating without updating GitHub breaks all PR E2E until fixed — hence the fixed order (Vercel → GitHub → re-run E2E) and doing it only on a suspected leak.
- Vercel bypass found invalid during verification → that is a finding, not an automatic rotation; Gabriel decides and then follows the leak-response order.

## Preguntas — respondidas por el PO

> Answered by **PO (Cadenza), 2026-12-10**. Recorded as ADR-004..008 in `decisions.md`. None stays open for Gabriel; he still approves `spec.md` before code and performs the Vercel-UI confirmation.

1. **Is the Vercel-side bypass still valid and labeled for QA Playwright?** — **Answered.**
   **PO answer:** Gabriel confirms in the Vercel UI that the bypass is still valid. Verify only, no rotation. (AC-6)

2. **Scheduled rotation cadence?** — **Answered.**
   **PO answer:** No scheduled rotation. Only on a suspected leak, in this order: Vercel, then GitHub, then re-run E2E. (AC-7)

3. **Separate bypass for production Deployment Protection vs previews?** — **Answered.**
   **PO answer:** One bypass for previews and QA. Don’t touch prod. (AC-5, AC-7)

4. **Can this ticket close as “docs + verify” given wiring exists?** — **Answered.**
   **PO answer:** Yes, close it as docs plus verification.

5. **Who may read the secret value?** — **Answered.**
   **PO answer:** Only Gabriel sees the value, and it is never printed. (AC-8)

## AC → test traceability

| AC | Verification |
|----|----------------|
| AC-1 | Green `e2e-qa.yml` on a PR (preview protected) |
| AC-2 | Artifact secret scan + code review (no echo) |
| AC-3 | Docs section |
| AC-4 | `gh secret list` shows name only |
| AC-5 | Review |
| AC-6 | Gabriel’s Vercel-UI confirmation noted in As built (no value) |
| AC-7 | `docs/QA.md` leak-response section (order Vercel → GitHub → re-run E2E; no schedule) |
| AC-8 | Artifact secret scan + review (no echo/print anywhere) |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-69
- **Notes / deltas from this spec:** …
