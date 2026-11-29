# KAN-156 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-156 |
| **Status** | Approved |

## Approach

Admin-portal only. Add two nullable amount columns on `cadenza_properties` and an append-only, company-scoped history table. Single-property edits go through the existing property create/update APIs, which compare old vs new and insert history rows in the same request (or a small helper used by both). Bulk preview is a filtered SELECT. Bulk apply runs in one database transaction (SQL function / RPC or a carefully ordered API transaction) so a stale set aborts with no writes. Office-only authorization uses the existing `OFFICE_ROLES` set (`owner`, `admin`, `operations`). No new cron, no email, no technician-app UI, no Vercel env vars.

## Components

| Area | Change |
|------|--------|
| DB / migrations | `20261129160000_property_pricing_model.sql` (idempotent, additive) + `supabase/migrations/rollback/20261129160000_property_pricing_model_rollback.sql`. New columns, history table, indexes, RLS. Optional `apply_property_price_bulk` RPC with `SECURITY DEFINER`, table-qualified `company_id`, and `auth.uid()` / passed company check. No backfill, so no backup table. |
| API | Extend property GET/POST/PUT. New `GET /api/properties/[id]/price-history`, `POST /api/properties/price-bulk/preview`, `POST /api/properties/price-bulk/apply`. Strip amounts for non-office roles. 401 / 403 / 404 / 409 as in the spec. |
| Admin UI | Property form inputs; detail amounts + history; list columns; `/properties/price-bulk` preview/apply page. en/es strings in `admin-portal/messages`. |
| Mobile | None. |
| Email / external | None. Do not send any email. |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Prod and develop share one database | Additive, nullable columns with checks; no backfill; rollback file ready before apply. |
| Partial bulk updates | Single transaction / RPC; abort if any next value is negative or the set does not match the preview. |
| Cross-company leakage | Every query filters `company_id`; RLS on the new table; tests for foreign 404. |
| Technicians seeing customer price | Strip fields in list/detail GET; UI hidden unless office; PUT/POST of amounts from non-office is 403. |
| Rounding / float noise | Store and parse as numeric with two decimals; compare with numeric equality, not floats. |
| Public repo privacy | Specs and code comments stay generic. Do not commit interview notes, backlog files dated 2026-11-13, or client data. |

## Test plan

- Unit: parse/validate amounts; office vs technician authorization; history writes; preview; stale apply 409; negative 400; unauthenticated 401; foreign 404.
- E2E (Development, QA/qa-billing tenants, system Chrome): office sets prices and sees history; bulk preview then apply; history shows the batch; technician cannot see amounts; unauthenticated new endpoints 401.
- Manual / ops: after production deploy, `GET /login` 200, `GET /api/billing/plans` 200, new endpoints 401 without auth. No production env-var changes.

## Rollout

1. Write SDD and land the branch work (commit often).
2. Apply the migration with the Supabase MCP `apply_migration` on project `ejhrfnauifgvopshnnuv` (not from CI). Rollback SQL is already in the repo.
3. Merge to `develop` (squash `--admin` if core CI is green and only known Preview E2E flakes remain), then `develop` → `main` (`--merge --admin`).
4. Confirm Vercel `cadenza.app` production is READY and run the smoke checks.
5. Docs PR with the As built section; move Jira to Done.
