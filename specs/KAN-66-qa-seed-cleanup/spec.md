# KAN-66 — QA: Seed and cleanup scripts limited to the QA company

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-66 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) E2E; [KAN-68](https://agasocial.atlassian.net/browse/KAN-68) Maestro (separate sim tenant) |
| **Status** | Proposed |
| **PR** | _(docs-only on this branch)_ |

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
4. Guard/dry-run mode can prove zero rows changed for a canary non-QA `company_id`.

### Dónde vive en la navegación

- **No UI / no menu item.** CLI + CI only (`scripts/`, `package.json` scripts).

### Wireframe (texto)

N/A.

```
qa:seed → [QA company fixtures]
qa:cleanup → [QA rows/objects only]
qa:seed --dry-run / guard test → assert other companies unchanged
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
- Cleanup: jobs, reports, photos (DB + **QA objects** in `report-photos` if path-prefixed/owned by QA), routes/stops/schedules, properties (deactivate or as today) — **never** delete QA company or primary qa-admin/qa-tech users.
- Idempotent seed usable before each E2E run; cleanup after.
- Automated guard (unit/integration with service role against Development): canary count for a non-QA company unchanged across seed+cleanup dry exercise — or a static test that parses/asserts every `.update/.delete/.insert` uses the QA filter helper.
- Document usage in `docs/QA.md`.

### Non-goals

- Staging database.
- Migrations.
- Touching sim-company / demo / `qa-billing-*` tenants (separate cleanups).
- New secrets (uses existing `SUPABASE_*`, `QA_TECH_PASSWORD`).
- Admin UI / menu items.
- Deleting auth users qa-admin / qa-tech or the company row.

## Requirements

1. Single hardcoded QA company id (constant); refuse to run if overridden to demo/sim ids.
2. Central helper e.g. `assertQaCompanyId(id)` / `scopedToQa(query)` used by seed and cleanup.
3. Seed creates/reuses: properties, route, stops, today’s jobs assigned to qa-tech, Pro subscription for plan gating — idempotent.
4. Cleanup deletes/soft-deletes only QA-scoped operational data; optional qa-tech2/3 removal only when profile.company_id === QA.
5. Storage: remove objects under QA ownership in `report-photos` (define path convention or join via `cadenza_report_photos`); never recursive-delete the whole bucket.
6. Guard test in CI or `npm run qa:guard` proving non-QA canary unchanged (see questions).
7. No migrations; no RLS policy changes.
8. Logs must never print service role key or passwords.

## Acceptance criteria

- **AC-1:** `qa:seed` is idempotent and only inserts/updates rows with QA `company_id` (and QA auth users for tech2/3).
- **AC-2:** `qa:cleanup` only mutates QA-scoped rows; never deletes the QA company or qa-admin/qa-tech users.
- **AC-3:** Script aborts if a mutate would apply without QA company scope / on mismatched id.
- **AC-4:** Guard test or `qa:guard` fails if a non-QA canary company’s row counts change across a seed+cleanup cycle (or equivalent static proof Gabriel accepts).
- **AC-5:** QA photo files in `report-photos` referenced by QA rows are removed on cleanup (or explicitly deferred with Gabriel OK).
- **AC-6:** `e2e-qa.yml` keeps using these scripts; docs updated; no migration files added.
- **AC-UX-1…5:** N/A, no UI.

## Data model & API

- **No migration.** Uses existing tables: `cadenza_properties`, `cadenza_routes`, `cadenza_route_stops`, `cadenza_route_stop_schedules`, `cadenza_service_jobs`, `cadenza_service_reports`, `cadenza_report_photos`, `cadenza_billing_subscriptions`, profiles/auth.
- Storage bucket `report-photos` (existing).

## Costs

- $0 (scripts + CI seconds).

## Edge cases

- Soft-delete vs hard-delete tables (jobs/routes already soft-delete).
- Cleanup deleting qa-admin subscription → seed must recreate before next full-flow (already does).
- Parallel CI jobs on two PRs sharing QA company → document serialization risk; recommendation: one QA company is OK with serial E2E workers; optional future lock (out of scope unless Gabriel asks).
- Sim/demo company ids must never appear in mutate filters.

## Preguntas para Gabriel

1. **Guard style:** live canary count against Development vs static/lint test that every mutate uses `scopedToQa`?
   **Recommendation:** **Both light:** helper + a Jest/node test that seed/cleanup functions call `assertQaCompanyId`; optional nightly canary later. Avoid flaky live canary on every PR if counts are noisy.

2. **Storage cleanup for `report-photos`:** implement now vs document defer?
   **Recommendation:** **Implement** path-safe delete for objects linked from QA `cadenza_report_photos` rows before deleting those rows.

3. **Keep deleting qa-admin subscription on cleanup?**
   **Recommendation:** **Yes** only if seed always recreates Pro (today’s behavior); otherwise leave subscription and reset jobs only — prefer current recreate for plan-gating determinism.

4. **Should cleanup refuse to run when `CI` is unset unless `--i-know-this-is-shared-db`?**
   **Recommendation:** **Yes** for humans: require `--confirm-shared-db` locally; CI sets `CI=true` and skips the flag. Reduces accidental local wipes… of QA only, but still good friction.

5. **Parallel PR E2E contention on one QA company — acceptable?**
   **Recommendation:** Accept for now (serial workers per workflow). Revisit a lease table only if collisions bite.

## AC → test traceability

| AC | Test / check |
|----|----------------|
| AC-1 | Manual/CI seed twice; Jest on seed helpers |
| AC-2 | Cleanup assertions + code review checklist |
| AC-3 | Unit tests for `assertQaCompanyId` abort |
| AC-4 | `qa:guard` or static scope test |
| AC-5 | Cleanup removes storage objects for QA photo rows |
| AC-6 | Workflow still calls `npm run qa:seed` / `qa:cleanup`; no new migration |
| AC-UX-1…5 | N/A |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-66
- **Notes / deltas from this spec:** …
