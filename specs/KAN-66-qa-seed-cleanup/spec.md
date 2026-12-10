# KAN-66 — QA: Seed and cleanup scripts limited to the QA company

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-66 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) E2E; [KAN-68](https://agasocial.atlassian.net/browse/KAN-68) Maestro (separate sim tenant) |
| **Status** | PO-reviewed — pending Gabriel's approval for code |
| **PR** | _(docs-only on this branch)_ |

> **PO review (Cadenza), 2026-12-10:** questions 1–5 answered by the PO (see *Preguntas* below and `decisions.md` ADR-006..010). Gabriel still approves `spec.md` before code.
>
> Privacy: no customer data. The QA company UUID and `qa-*@cadenzaops.com` fixtures are test infrastructure (already in `docs/QA.md`).
>
> **Shared DB warning:** prod and develop share one Supabase project. Seed/cleanup must never touch other companies. **No migrations** in this ticket.

**Docs-only on this branch.**

## What exists today (inventory, `origin/develop`)

| Piece | Today | Gap |
|-------|-------|-----|
| **Script** | `scripts/qa-seed-cleanup.ts` + npm `qa:seed` / `qa:cleanup` | Hardening + automated guard test missing |
| **Scope** | Hardcoded QA company id `45173a02-9f30-4a07-89bb-16923bd043b5`; refuses if equal to demo id | No runtime abort if a row’s `company_id` ≠ QA before mutate; mostly relies on `.eq('company_id', QA_COMPANY_ID)` |
| **Seed** | Properties, route, stops, today’s jobs for qa-tech; Pro sub for qa-admin; optional qa-tech2/3 | Idempotent enough for CI; document invariants |
| **Cleanup** | Deletes QA report photos **rows**, reports; soft-deletes jobs/routes/stops; deactivates properties; deletes qa-admin subscriptions; deletes qa-tech2/3 only if profile is QA | **Storage** objects in `report-photos` may remain; deleting qa-admin subscription every cleanup is aggressive (re-seed restores) |
| **Users / company** | Does not delete qa-admin, qa-tech, or the company row | Must stay that way (Jira DoD) |
| **CI** | `e2e-qa.yml` runs seed before / cleanup after Playwright | Depends on this script |
| **Guard test** | None dedicated | Jira asks for a test/guard that other companies are untouched |
| **Billing cleanup** | Separate `qa:billing-cleanup` for `qa-billing-*` | Out of scope except “do not collide” |
| **Sim company** | `scripts/sim-company` uses a different company id and refuses shared QA | Must remain untouched by this script |

## Análisis UX previo

N/A, no UI — server/CI scripts only. No admin menu items.

### Usuario y momento

N/A (CI job / developer CLI).

### Job story

When I run E2E, I want idempotent seed and cleanup that can only mutate the QA company, so the shared database stays safe for real tenants.

### Flujo

1. `npm run qa:seed` (service role) → upsert QA fixtures.
2. Playwright runs.
3. `npm run qa:cleanup` → remove/soft-delete only QA-scoped rows (+ QA storage objects if approved).
4. A static/unit test proves every mutation goes through `assertQaCompanyId` / `scopedToQa` (no live canary).

### Dónde vive en la navegación

- **No UI / no menu item.** CLI + CI only (`scripts/`, `package.json` scripts).

### Wireframe (texto)

N/A.

```
qa:seed → [QA company fixtures]
qa:cleanup → [QA rows/objects only]
qa:cleanup --dry-run → logs QA storage paths (no delete)
static/unit test → every mutation uses assertQaCompanyId / scopedToQa
```

### Estados: vacío / carga / error

| State | Behavior |
|-------|----------|
| **Empty** | Seed creates fixtures; cleanup is no-op-safe if already clean. |
| **Loading** | N/A. |
| **Error** | Missing env → abort; QA company missing → abort; any attempted non-QA `company_id` → **abort** (no partial cross-tenant write). |

### Copy (en / es)

N/A.

### ¿Lo puede hacer el agente de operaciones?

No.

### Criterios UX

- **AC-UX-1…5:** N/A, no UI.

## Problem

Prod and develop share Supabase. E2E needs disposable data, but a bug in seed/cleanup could delete or alter another company’s rows. Scripts exist and are mostly scoped; Jira still requires explicit guards, storage cleanup for QA photos, and a verification that other companies are never modified — without migrations and without deleting QA users or the QA company.

## Scope

### In scope

- Harden `scripts/qa-seed-cleanup.ts` (and docs): every mutate path scoped to QA `company_id`; abort on mismatch.
- Cleanup: jobs, reports, photos (DB + **QA objects** in `report-photos`, taken **only** from QA `cadenza_report_photos` rows), routes/stops/schedules, properties (deactivate or as today) — **never** delete QA company or primary qa-admin/qa-tech users.
- Idempotent seed usable before each E2E run; cleanup after.
- Automated guard (PO, question 1): a **static or unit test** that asserts every `.insert/.update/.upsert/.delete` (and storage `remove`) in the scripts goes through `assertQaCompanyId` / `scopedToQa`. **No live canary** against the shared DB.
- Local friction: `--confirm-shared-db` required when `CI` is unset.
- Document usage in `docs/QA.md`.

### Non-goals

- Staging database.
- Migrations.
- Touching sim-company / demo / `qa-billing-*` tenants (separate cleanups).
- New secrets (uses existing `SUPABASE_*`, `QA_TECH_PASSWORD`).
- Admin UI / menu items.
- A lock or lease table for parallel E2E runs (would be a migration; question 5).
- A live canary check against other companies’ row counts.
- Deleting auth users qa-admin / qa-tech or the company row.

## Requirements

1. Single hardcoded QA company id (constant); refuse to run if overridden to demo/sim ids.
2. Central helper e.g. `assertQaCompanyId(id)` / `scopedToQa(query)` used by seed and cleanup.
3. Seed creates/reuses: properties, route, stops, today’s jobs assigned to qa-tech, Pro subscription for plan gating — idempotent.
4. Cleanup deletes/soft-deletes only QA-scoped operational data; optional qa-tech2/3 removal only when profile.company_id === QA.
5. Storage (PO, question 2): remove objects in `report-photos` **only at paths taken from QA rows of `cadenza_report_photos`**; **log the paths before deleting**; never list+delete or recursive-delete the bucket. The cleanup supports a `--dry-run` that prints those paths and deletes nothing; **the PR must show the dry-run output (paths only, no secrets) before the real delete is run.**
6. Guard: a static or unit test (runs in the normal unit-test job) failing if any mutation bypasses `assertQaCompanyId` / `scopedToQa`. No live canary.
7. No migrations; no RLS policy changes.
8. Logs must never print service role key or passwords.
9. Subscription (PO, question 3): cleanup keeps deleting the qa-admin subscription **because seed recreates the Pro subscription**; the PR confirms this (seed → cleanup → seed leaves qa-admin on Pro).
10. Local run (PO, question 4): when `CI` is unset, the scripts refuse to run unless `--confirm-shared-db` is passed. CI sets `CI=true` and needs no flag.
11. Concurrency (PO, question 5): parallel PR E2E runs on the one QA company are an accepted risk for now (serial workers per workflow). **No lock or lease table**, since that would need a migration; documented in `docs/QA.md`.

## Acceptance criteria

- **AC-1:** `qa:seed` is idempotent and only inserts/updates rows with QA `company_id` (and QA auth users for tech2/3).
- **AC-2:** `qa:cleanup` only mutates QA-scoped rows; never deletes the QA company or qa-admin/qa-tech users.
- **AC-3:** Script aborts if a mutate would apply without QA company scope / on mismatched id.
- **AC-4:** A static or unit test fails if any mutation in the QA scripts does not go through `assertQaCompanyId` / `scopedToQa`. No live canary.
- **AC-5:** QA photo files in `report-photos` referenced by QA `cadenza_report_photos` rows are removed on cleanup; paths come only from those rows, are logged before deletion, and the bucket is never wiped.
- **AC-6:** `e2e-qa.yml` keeps using these scripts; docs updated; no migration files added.
- **AC-7:** The PR shows a `--dry-run` of cleanup listing the storage paths (paths from QA `cadenza_report_photos` rows only) **before** the real delete is performed.
- **AC-8:** The PR confirms that deleting the qa-admin subscription on cleanup is safe because seed recreates the Pro subscription.
- **AC-9:** With `CI` unset, `qa:seed` / `qa:cleanup` abort unless `--confirm-shared-db` is given; with `CI=true` they run without it.
- **AC-10:** No lock or lease table and no migration is added; parallel-run contention is documented as an accepted risk.
- **AC-UX-1…5:** N/A, no UI.

## Data model & API

- **No migration.** Uses existing tables: `cadenza_properties`, `cadenza_routes`, `cadenza_route_stops`, `cadenza_route_stop_schedules`, `cadenza_service_jobs`, `cadenza_service_reports`, `cadenza_report_photos`, `cadenza_billing_subscriptions`, profiles/auth.
- Storage bucket `report-photos` (existing).

## Costs

- $0 (scripts + CI seconds).

## Edge cases

- Soft-delete vs hard-delete tables (jobs/routes already soft-delete).
- Cleanup deleting qa-admin subscription → seed must recreate before next full-flow (already does; confirmed in the PR, AC-8).
- Parallel CI jobs on two PRs sharing QA company → accepted for now (PO); document the serialization risk; no lock/lease table (it would be a migration).
- A QA photo row whose storage object is already gone → log and continue; never widen the delete.
- Sim/demo company ids must never appear in mutate filters.

## Preguntas — respondidas por el PO

> Answered by **PO (Cadenza), 2026-12-10**. Recorded as ADR-006..010 in `decisions.md`. None stays open for Gabriel; he still approves `spec.md` before code.

1. **Guard style:** live canary count against Development vs static/lint test that every mutate uses `scopedToQa`? — **Answered.**
   **PO answer:** A static or unit test that checks every mutation goes through `assertQaCompanyId` / `scopedToQa`. No live canary. (AC-4)

2. **Storage cleanup for `report-photos`:** implement now vs document defer? — **Answered.**
   **PO answer:** Storage cleanup only on paths taken from QA rows of `cadenza_report_photos`, logging the paths before deleting. The PR must show a dry-run with those paths before the real delete. Never delete the whole bucket. (AC-5, AC-7)

3. **Keep deleting qa-admin subscription on cleanup?** — **Answered.**
   **PO answer:** Yes, keep it, because the seed recreates the Pro subscription. Confirm this in the PR. (AC-8)

4. **Should cleanup refuse to run when `CI` is unset unless `--confirm-shared-db`?** — **Answered.**
   **PO answer:** Yes, `--confirm-shared-db` is required locally when `CI` is not set. (AC-9)

5. **Parallel PR E2E contention on one QA company — acceptable?** — **Answered.**
   **PO answer:** Accepted for now. No lock or lease table, because that would be a migration. (AC-10)

## AC → test traceability

| AC | Test / check |
|----|----------------|
| AC-1 | Manual/CI seed twice; Jest on seed helpers |
| AC-2 | Cleanup assertions + code review checklist |
| AC-3 | Unit tests for `assertQaCompanyId` abort |
| AC-4 | Static/unit test over `scripts/qa-seed-cleanup.ts` (every mutation via `assertQaCompanyId` / `scopedToQa`) |
| AC-5 | Cleanup removes storage objects for QA photo rows only; unit test on path selection |
| AC-6 | Workflow still calls `npm run qa:seed` / `qa:cleanup`; no new migration |
| AC-7 | PR description: `--dry-run` output (paths only) before the real delete |
| AC-8 | PR description: seed → cleanup → seed leaves qa-admin on Pro |
| AC-9 | Unit test: abort without `--confirm-shared-db` when `CI` unset; passes when `CI=true` |
| AC-10 | Code review: no new migration / table; `docs/QA.md` risk note |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-66
- **Notes / deltas from this spec:** …
