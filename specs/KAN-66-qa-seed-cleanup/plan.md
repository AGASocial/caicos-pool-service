# KAN-66 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-66 |
| **Status** | PO-reviewed — pending Gabriel's approval for code |

Docs first. **No migration.** Follow-up PR hardens `scripts/qa-seed-cleanup.ts` only after approval.

## Approach

Refactor the existing seed/cleanup script around a single QA scope helper, add storage object cleanup for QA photo rows (paths from QA rows only, logged, with a `--dry-run`), add a static/unit guard test, and document local `--confirm-shared-db` friction.

## Components

| Area | Change |
|------|--------|
| DB / migrations | **None** (shared DB; script-only) |
| Scripts | `scripts/qa-seed-cleanup.ts` (+ `--dry-run` for cleanup) |
| Tests | Static/unit test: every mutation goes through `assertQaCompanyId` / `scopedToQa`; abort helpers; `--confirm-shared-db` behavior. No live canary |
| CI | Keep calling `qa:seed` / `qa:cleanup`; guard test runs in the normal unit-test job |
| Docs | `docs/QA.md` |
| Admin UI / Mobile | None |

## Sequencing (after approval)

1. Extract `QA_COMPANY_ID` + `assertQaCompanyId` / scoped mutate helpers.
2. Inventory every insert/update/delete; route through helpers.
3. Before deleting photo rows, delete linked storage objects in `report-photos` — paths only from QA `cadenza_report_photos` rows, logged before deleting; add `--dry-run`.
4. Add the static/unit guard test (no live canary).
5. Local confirm flag; CI bypass via `CI=true`.
6. Docs (incl. accepted parallel-run risk; no lock/lease table).
7. PR: attach the cleanup `--dry-run` path listing **before** the real delete; confirm seed recreates the qa-admin Pro subscription.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Cross-tenant delete | Hardcoded id + assert on every path + static/unit guard test |
| Bucket wipe | Only delete paths from QA photo rows; paths logged first; dry-run shown in the PR |
| Parallel PR runs collide | Accepted (ADR-010); serial workers; no lock table |
| Breaking E2E | Keep seed idempotent; run full-flow after change |
| Accidental local run | `--confirm-shared-db` when not CI |

## Test plan

- Unit: abort on bad company id.
- Integration: seed → cleanup → seed on Development (QA only).
- Regression: `e2e-qa.yml` / local full-flow.

## Rollout

- Spec approval → script PR → `develop`. No Supabase migration apply. No new secrets.
