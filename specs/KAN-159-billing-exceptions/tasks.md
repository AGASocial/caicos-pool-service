# KAN-159 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-159

> Status: **Drafted — awaiting Gabriel's approval.** Do not start implementation until Gabriel approves `spec.md` and resolves the open questions. No migration is proposed. KAN-157 is not edited or applied from this ticket.

## Docs (this branch: `docs/kan-159-billing-exceptions`)

- [x] Spec drafted (`spec.md`: existing behavior, Análisis UX previo, AC-1..12, AC-UX-1..5, data model & API, edge cases, open questions with recommendations, AC → test traceability)
- [x] Technical plan (`plan.md`)
- [x] Decision log (`decisions.md`, ADR-001..009, all `Proposed`)
- [x] Tasks linked to Jira (`tasks.md`)
- [ ] Spec approved by Gabriel (record answers to open questions in `spec.md`; flip ADRs to `Accepted`)
- [ ] Add KAN-159 row to `specs/README.md` when a docs PR merges (not edited in this draft)

## Implementation (only after Gabriel's approval)

- [ ] **No migration.** Confirm the product PR adds no file under `supabase/`, no env var, no feature flag. Rollback: N/A — no migration. Do not touch KAN-157, 214, 215, or 216 files.
- [ ] Pure helper `admin-portal/src/lib/billing-exceptions.ts` (all 4 rules, `previousPeriodRange`, `isPropertyExpectedInRange`, reusing `payroll-rates.ts`, `property-pricing.ts`, `route-stop-schedule.ts`, `schedule.ts`)
- [ ] API route `GET /api/reports/billing-exceptions` (`report.view`, 401/403/404/400/200, explicit `company_id` filters, paged reads, `Cache-Control: no-store`)
- [ ] Client hook `admin-portal/src/lib/billing-exceptions-client.ts` (TanStack Query)
- [ ] Page `/invoices/exceptions` (`EntitlementGate resource="report" action="view"`, `PageHeader`, URL-synced filters, default previous Mon–Sun Chicago via `payroll-dates.ts`, 4 summary cards + 4 sections, 1280 table / 375 cards, deep links, `min-h-11`, all states; use KAN-214 kit only if already on `develop`)
- [ ] Temporary entry points: links on `/payroll` and `/reports` forwarding `date_from` and `date_to`. Leave `Navigation.tsx` unchanged unless KAN-213 + KAN-205 have already un-hidden **Customer billing**, in which case un-hide reserved **Excepciones** and drop the temporary `/payroll` action
- [ ] i18n en/es `billingExceptions_*` keys in `messages/en.json` and `messages/es.json`
- [ ] Unit, route, and component tests mapped to AC-1..12 (including `Navigation.test.tsx` asserting no `/invoices/exceptions` sidebar link while 213+205 unshipped, and i18n parity)
- [ ] `web-design-guidelines` and `cadenza-ux` review on new UI files
- [ ] `npm run lint`, `tsc`, `npm test`, `npm run build` in `admin-portal/` (build gate)
- [ ] Playwright E2E `admin-portal/e2e/billing-exceptions.spec.ts` against Development, QA / `qa-billing` tenants only, known-bad fixtures, no customer email, no real charges; screenshots at 375 and 1280; MP4 on `e2e-media` embedded in the **product** PR (not this docs branch)
- [ ] Product PR to `develop`, then `develop` → `main`; Vercel production READY; smoke `/login`, `/api/billing/plans`, and unauthenticated `GET /api/reports/billing-exceptions` → 401
- [ ] Fill **As built** in `spec.md`, update status and Jira

## Follow-ups owned by other tickets (not this one)

- **KAN-160:** Excel import (out of scope here).
- **KAN-205:** Customer invoicing, `/api/invoices/*` API prefix, and un-hiding the **Facturación al cliente** / **Customer billing** sidebar section (including **Excepciones**).
- **KAN-213:** New navigation and IA (already reserves `/invoices/exceptions`).
- **KAN-157:** Priced extras on jobs (not edited or applied by this ticket).
- **Ops agent (Phase C):** Tool calling `GET /api/reports/billing-exceptions` with user JWT and `report.view`.
