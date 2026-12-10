# KAN-65 — QA: Playwright E2E (admin-portal + technician Expo web) against Vercel previews

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-65 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-66](https://agasocial.atlassian.net/browse/KAN-66) seed/cleanup; [KAN-67](https://agasocial.atlassian.net/browse/KAN-67) CI gates; [KAN-69](https://agasocial.atlassian.net/browse/KAN-69) bypass secret; [KAN-149](https://agasocial.atlassian.net/browse/KAN-149) Stripe Link; [KAN-150](https://agasocial.atlassian.net/browse/KAN-150) video process |
| **Status** | PO-reviewed — pending Gabriel's approval for code |
| **PR** | _(docs-only on this branch; follow-up PR only for documented gaps)_ |

> **PO review (Cadenza), 2026-12-10:** questions 1–5 answered by the PO (see *Preguntas* below and `decisions.md` ADR-005..009). Gabriel still approves `spec.md` before code.
>
> Privacy: no customer data. QA emails (`qa-admin@` / `qa-tech@cadenzaops.com`) and QA company id are test fixtures already documented in `docs/QA.md`.
>
> No secrets in this file — env var **names** only.

**Docs-only:** no app code, no migration, no production env changes from this branch.

## What exists today (inventory, `origin/develop`)

Much of KAN-65 is **already shipped**. This spec inventories reality and defines what remains to call the ticket **Built**.

| Piece | Today | Gap |
|-------|-------|-----|
| **Workflow** | `.github/workflows/e2e-qa.yml` on PRs to `develop`: lint/typecheck matrix, unit tests, wait-for-vercel-preview (bypass header), seed, Expo web export + serve `:8081`, Playwright, cleanup, artifact upload, PR comment, `E2E QA Status` aggregate | CI Playwright invocation runs only `full-flow` + three billing specs — **not** the full `admin-portal/e2e/*.spec.ts` set (~25 files) |
| **Config** | `admin-portal/playwright.config.ts`: sequential workers, CI retries=2, bypass headers, video off unless `PLAYWRIGHT_VIDEO=on`, secret-safe trace/screenshot policy | Align docs with current video rule (KAN-150) |
| **Core flow** | `e2e/full-flow.spec.ts`: admin login + live board; tech login; `en_route` → complete with report + photo; admin reports; Pro gating | Ticket also lists admin **properties / routes / job create-assign** as first-class flows — today those are mostly **seeded**, not UI-created in `full-flow` |
| **Feature specs** | Many ticket-specific specs (billing, voice notes, ops-agent, etc.) run locally; most **not** in CI list | Decide which must be CI-required vs local-only (cost/flake) |
| **QA scoping** | Seed/cleanup scripts + docs insist on QA company `45173a02-…` | Hardening / guard tests → KAN-66 |
| **Bypass** | Header wired in config + workflow | Secret lifecycle → KAN-69 |
| **Branch protection** | Documented in `docs/QA.md` | Enforce in GitHub settings → KAN-67 |
| **Artifacts** | HTML report + screenshots artifacts; PR comment with pass/fail + coverage | Videos not required in CI (correct under new rule) |

## Análisis UX previo

N/A for product UI — QA/process ticket. No admin menu items, no new product screens.

### Usuario y momento

N/A (CI / developer running Playwright). Product actors under test: **qa-admin** (admin portal) and **qa-tech** (Expo web).

### Job story

When I open a PR to `develop`, I want Playwright to exercise admin + technician happy paths against the Vercel preview (and Expo web), so that regressions fail the check before merge.

### Flujo

1. PR → `e2e-qa.yml` starts.
2. Lint / unit gates → wait for Vercel preview URL (bypass header).
3. `qa:seed` (QA company only) → build/serve technician Expo web.
4. Playwright against preview + `localhost:8081`.
5. Cleanup → upload report/screenshots → PR comment → `E2E QA Status`.

### Dónde vive en la navegación

- **No new menu item.** Tests drive existing routes (`/auth/login`, dashboard/Hoy, reports, tech home).

### Wireframe (texto)

N/A product UI. CI pipeline sketch:

```
PR → lint/tsc → unit → wait preview → seed → expo web :8081
   → playwright (full-flow [+ agreed specs]) → cleanup → artifacts → PR comment
```

### Estados: vacío / carga / error

| State | Behavior |
|-------|----------|
| **Loading** | Playwright waits / timeouts; retries in CI (2). |
| **Empty** | Seed must provide today’s jobs; else tech tests fail (not silent). |
| **Error** | Failed check; PR comment ❌; traces/screenshots on failure (local); CI keeps secret-safe settings. |
| **Upstream fail** | `e2e-tests` `if: always()` fails hard if preview wait failed (no skipped-as-green). |

### Copy (en / es)

N/A product copy. PR comment is English (existing template).

### ¿Lo puede hacer el agente de operaciones?

No.

### Criterios UX

- **AC-UX-1:** N/A, no UI — no new menu item.
- **AC-UX-2:** N/A, no UI — pipeline empty/loading/error covered above.
- **AC-UX-3:** N/A, no UI — optional: keep 375/1280 screenshots for feature PRs, not required for this ticket’s DoD.
- **AC-UX-4:** N/A, no UI.
- **AC-UX-5:** N/A, no UI.

## Problem

KAN-65’s Definition of Done is a stable Playwright suite on every `develop` PR against protected previews, with artifacts and a PR summary, scoped to the QA company. The pipeline and core flow largely exist; remaining work is to **close gaps** (coverage vs ticket list, which specs are CI-required, docs alignment) without expanding product UI or adding menu items.

## Scope

### In scope

- Confirm / complete admin + tech flows listed in Jira against Development / preview:
  - Admin: login, view properties/routes (**seeded data**; no create/assign through the UI), jobs assigned to qa-tech, review reports/photos.
  - Admin CI smoke (PO, question 1): with a signed-in session, open the **Properties** list and the **Routes** list and assert they render the seeded rows.
  - Tech (Expo web): login, today’s jobs, status transitions through `completed` in CI (`pending` → `en_route` → `in_progress` → `completed`), fill `cadenza_service_reports`. `skipped` is **not** run in CI (question 4).
- Keep CI workflow: wait for preview, bypass header, seed → test → cleanup, HTML artifact, PR comment, retries.
- Document required vs optional Playwright files for CI.
- Align `docs/QA.md` with current secret-safe Playwright settings and video rule (pointer to KAN-150).

### Non-goals

- New admin menu items or product features.
- Native camera/GPS (KAN-68 Maestro).
- Branch protection admin clicks (KAN-67) beyond documenting required check names.
- Creating or assigning properties / routes / jobs through the UI in CI (seed covers it).
- Adding feature specs to the CI allowlist (they run locally or by dispatch).
- Creating/rotating the bypass secret (KAN-69).
- Stripe Link (KAN-149).
- Migrations; production Vercel env (Gabriel only).
- Running E2E against production.

## Requirements

1. **CI entry:** `e2e-qa.yml` remains the single PR workflow for E2E against Vercel preview + Expo web.
2. **Actors:** only QA company users (`qa-admin@` / `qa-tech@cadenzaops.com`); passwords from GitHub Secrets / local env — never committed.
3. **Bypass:** `VERCEL_AUTOMATION_BYPASS_SECRET` → `x-vercel-protection-bypass` (+ set-cookie) on app origins only — not on `checkout.stripe.com`.
4. **Data:** seed before / cleanup after (KAN-66); no writes outside QA company id.
5. **Stability:** `retries: 2` in CI; `workers: 1`; serial where shared state; document flake playbook (re-run job; do not disable required check).
6. **Artifacts:** Playwright HTML + screenshots uploaded; PR comment updated in place; secret scan on artifacts (already in workflow).
7. **Coverage (PO decision, question 1):** CI uses **seed data + a light smoke** that opens the Properties and Routes lists with a signed-in session (extend `full-flow` or a thin spec in the existing allowlist). **No creating or assigning through the UI.** Document that UI create/assign is out of CI.
8. **Local target:** the default base URL is Development or localhost — **never prod** (question 5). Any helper that builds a base URL must refuse the production host or require an explicit opt-in that is not the default.
9. **Video:** CI video stays off; large-feature MP4 is KAN-150 / per-feature, not this ticket.

## Acceptance criteria

- **AC-1:** On a PR to `develop`, GitHub Actions waits for the Vercel preview and runs Playwright against that URL plus technician Expo web on CI.
- **AC-2:** Suite covers admin login + report/photo visibility and tech login + job status progression + service report (seeded jobs acceptable if documented).
- **AC-3:** HTML Playwright report is an Actions artifact; PR gets a summary comment (passed/failed/skipped + link to run).
- **AC-4:** CI uses limited retries; failures leave screenshots/traces per secret-safe config; no QA passwords in artifacts (existing scan step stays green).
- **AC-5:** Tests abort or no-op outside QA company scoping (enforced via seed/helpers; deepen under KAN-66).
- **AC-6:** `docs/QA.md` lists how to run locally, required secrets (**names** only), CI file allowlist, and flake handling.
- **AC-7:** No new admin-portal menu items; no migrations; no prod E2E.
- **AC-8:** CI runs a smoke that, signed in as the QA admin, opens the Properties list and the Routes list and asserts seeded rows render. It performs no create/assign action through the UI.
- **AC-9:** The CI Playwright allowlist stays `full-flow` + `billing-*`; every other spec runs locally or by `workflow_dispatch`. The allowlist is documented in `docs/QA.md`.
- **AC-10:** `skipped` is not exercised in CI; `docs/QA.md` says it is covered locally / by Maestro (KAN-68).
- **AC-11:** The default base URL is Development or localhost; no helper or doc defaults to the production URL.
- **AC-UX-1…5:** N/A, no UI.

## Data model & API

- **No migration.** Uses existing jobs/reports/photos tables and APIs.
- Shared Supabase DB: only QA company rows via seed/cleanup.

## Costs

- GitHub Actions minutes on each PR (already paid/free tier) — prefer not exploding the CI Playwright allowlist without need.
- Vercel preview + bypass: $0 incremental.
- **Total expected: $0/month** new SaaS spend.

## Edge cases

- Preview not ready / protection without secret → wait step fails → E2E job must **fail**, not skip.
- Expo web build succeeds without tsc (documented) — typecheck is a separate matrix job.
- Billing specs use throwaway tenants; full-flow uses shared QA company — cleanup order matters.
- Ops-agent and flag-gated suites stay local-only when flags are off on preview.
- Properties/Routes smoke depends on seed rows; if seed is empty the smoke fails (not silent), same as tech tests.

## Preguntas — respondidas por el PO

> Answered by **PO (Cadenza), 2026-12-10**. Recorded as ADR-005..009 in `decisions.md`. None stays open for Gabriel; he still approves `spec.md` before code.

1. **Properties / routes / job assign in CI:** seed-backed only, or add UI E2E that creates/assigns? — **Answered.**
   **PO answer:** In CI: seed data plus a light smoke test that opens the Properties and Routes lists with a signed-in session. No creating or assigning through the UI. (AC-8)

2. **Which `e2e/*.spec.ts` files are required in CI besides the current allowlist?** — **Answered.**
   **PO answer:** Keep the current list (`full-flow` and `billing-*`). Everything else runs locally or by dispatch. (AC-9)

3. **Is KAN-65 closable once docs + AC-2 smoke + allowlist are explicit, given the pipeline already exists?** — **Answered.**
   **PO answer:** Yes, close it as a gaps-and-docs ticket.

4. **Technician `skipped` status in CI?** — **Answered.**
   **PO answer:** `skipped` does not run in CI. (AC-10)

5. **Default local base URL remains Development / localhost, never production?** — **Answered.**
   **PO answer:** The default base URL is Development or localhost, never prod. (AC-11)

## AC → test traceability

| AC | Test / check |
|----|----------------|
| AC-1 | `.github/workflows/e2e-qa.yml` — wait-for-vercel + playwright step |
| AC-2 | `admin-portal/e2e/full-flow.spec.ts` |
| AC-3 | `report-results` job PR comment + artifacts |
| AC-4 | `playwright.config.ts` retries; artifact secret scan step |
| AC-5 | `scripts/qa-seed-cleanup.ts` + helpers (KAN-66) |
| AC-6 | `docs/QA.md` updates |
| AC-7 | Code review / grepping nav config in follow-up PR |
| AC-8 | Properties + Routes list smoke (in `full-flow.spec.ts` or a thin spec in the CI allowlist) |
| AC-9 | `e2e-qa.yml` Playwright file list + `docs/QA.md` allowlist section |
| AC-10 | `docs/QA.md` note; no `skipped` test in CI allowlist |
| AC-11 | Base-URL helper / `playwright.config.ts` default + `docs/QA.md` |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-65
- **Notes / deltas from this spec:** …
