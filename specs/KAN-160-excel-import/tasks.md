# KAN-160 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-160

> Status: **Approved — implementation in progress.** Gabriel approved the spec and migration on 2 Dec 2026, 11:18 AM America/Chicago.

## Docs (this branch)

- [x] Spec drafted (`spec.md`: existing behavior, Análisis UX previo, AC-1..12, AC-UX-1..5, data model & API, 10 open questions with recommendations, AC → test traceability, empty As built)
- [x] Technical plan (`plan.md`: architecture, proposed migration SQL + rollback, risks, test plan, rollout)
- [x] Decision log (`decisions.md`: ADR-001..008, all Proposed)
- [x] Tasks linked to Jira (`tasks.md`)
- [x] Spec and proposed migration approved by Gabriel (2 Dec 2026, 11:18 AM America/Chicago; ADRs Accepted)
- [ ] Add KAN-160 row to `specs/README.md` when the docs PR merges (not edited in this draft)

## Implementation (only after approval)

- [x] Verify existing `cadenza_property_price_history` CHECK constraint names on the shared database; add migration + rollback files under `supabase/migrations/` and apply via the Supabase MCP (`apply_migration`, name `property_spreadsheet_import`, remote version `20261202175613`, 2 Dec 2026, 11:56 AM America/Chicago). Rollback + live constraint backup: `supabase/migrations/rollback/20261202180000_property_spreadsheet_import_rollback.sql`
- [x] Pure helpers: `src/lib/property-import.ts` (CSV/XLSX parsing, validation, blank vs `CLEAR`, diffing, `computeImportPreviewToken`) and `src/lib/property-export.ts` (server-only `exceljs` `.xlsx` with `Properties` + `Instructions` sheets, `.csv` with BOM/CRLF/neutralization)
- [x] API routes: `GET /api/properties/export`, `POST /api/properties/import/preview`, `POST /api/properties/import/apply` (office-only, user JWT, company-scoped, `Cache-Control: no-store`, read-only handling, `409 STALE_PREVIEW`, `503 SCHEMA_PENDING`)
- [x] Admin UI: **Exportar / Export** and **Importar / Import** actions on `/properties` `PageHeader`; new `/properties/import` page (use KAN-215 only if already on `develop`, else mirror `/properties/price-bulk`); `source = 'import'` label in `PropertyPricing.tsx`; `Navigation.tsx` unchanged
- [x] i18n en/es keys: `propertyImport_*`, `propertyExport_*`, `pricing_source_import`
- [x] Unit, route, component, `Navigation.test.tsx`, and i18n parity tests mapped to AC-1..12 and AC-UX-1..5
- [x] Run `web-design-guidelines` and `.cursor/skills/cadenza-ux` on new UI files
- [x] `npm run lint`, `tsc`, `npm test`, `npm run build` in `admin-portal/` (build gate)
- [ ] Playwright E2E `admin-portal/e2e/property-import.spec.ts` against Development (QA / `qa-billing` tenants only, known fixtures, no customer email, no real charges); screenshots at 375 and 1280 px; MP4 pushed to `e2e-media` and embedded in the **product** PR
- [ ] Product PR to `develop`, then `develop` → `main`; confirm Vercel production READY and run smoke checks
- [ ] Fill **As built** in `spec.md`, update status to Built, move Jira KAN-160 to Done

## Follow-ups owned by other tickets (not this one)

- **KAN-213:** navigation IA rewrite (Import remains a `/properties` list action, never a sidebar item).
- **KAN-215:** shared preview → confirm → result flow (optional adoption if already on `develop` at implementation time; not built here).
- **KAN-157 / KAN-159 / KAN-214 / KAN-216:** separate tickets; untouched here.
- **Internal script (`admin-portal/scripts/import-properties-csv.ts`):** stays internal and out of scope.
- **Ops agent:** future tool may call the same office-gated endpoints with the user's JWT; out of scope here.
