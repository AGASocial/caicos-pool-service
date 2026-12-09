# KAN-66 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-66 |
| **Status** | Proposed |

Docs first. **No migration.** Follow-up PR hardens `scripts/qa-seed-cleanup.ts` only after approval.

## Approach

Refactor the existing seed/cleanup script around a single QA scope helper, add storage object cleanup for QA photo rows, add a guard test, and document local `--confirm-shared-db` friction.

## Components

| Area | Change |
|------|--------|
| DB / migrations | **None** (shared DB; script-only) |
| Scripts | `scripts/qa-seed-cleanup.ts` (+ optional small `scripts/qa-seed-guard.ts`) |
| Tests | Node/Jest tests for abort helpers; optional guard |
| CI | Keep calling `qa:seed` / `qa:cleanup`; maybe `qa:guard` |
| Docs | `docs/QA.md` |
| Admin UI / Mobile | None |

## Sequencing (after approval)

1. Extract `QA_COMPANY_ID` + `assertQaCompanyId` / scoped mutate helpers.
2. Inventory every insert/update/delete; route through helpers.
3. Before deleting photo rows, delete linked storage objects in `report-photos`.
4. Add guard test; wire npm script.
5. Local confirm flag; CI bypass via `CI=true`.
6. Docs + PR.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Cross-tenant delete | Hardcoded id + assert on every path + guard test |
| Bucket wipe | Only delete paths from QA photo rows |
| Breaking E2E | Keep seed idempotent; run full-flow after change |
| Accidental local run | `--confirm-shared-db` when not CI |

## Test plan

- Unit: abort on bad company id.
- Integration: seed → cleanup → seed on Development (QA only).
- Regression: `e2e-qa.yml` / local full-flow.

## Rollout

- Spec approval → script PR → `develop`. No Supabase migration apply. No new secrets.
