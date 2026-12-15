# Design: KAN-289 default visit reasons

Jira: https://agasocial.atlassian.net/browse/KAN-289

> Privacy: no customer data. **Migration SQL requires Gabriel approval before run on shared DB.**

## UX analysis

- **User / moment:** Owner/admin creating Trabajo puntual on `/jobs/new?mode=dispatch`.
- **Job story:** When I schedule a one-off visit, I want visit types already available so I can save without hunting a catalog.
- **Flow:** Open dispatch form → select populated Tipo de visita → save. If empty: show `visitKindsEmpty`, block submit.
- **Navigation:** Existing Jobs routes only — **no new menu item**.
- **Wireframe:** See `specs/KAN-289-default-visit-reasons/spec.md`.
- **States:** Loading (brief empty options), empty catalog message, API error, success with ≥1 options.
- **Copy en/es:** `visitKindsEmpty` + existing `visitKind*` keys.

## Open questions — recommendations

1. Seed vs inline create vs optional → **seed + backfill + empty UX**; defer inline create; keep required on dispatch.
2. ES seed labels → **keep English** (match original migration).
3. App insert vs trigger → **trigger helper** like cant-service.
4. Edge cache [] → document wait / optional TTL tweak.
5. Wizard mention → **no**.

## ADR summary

See `specs/KAN-289-default-visit-reasons/decisions.md` (ADR-001…004).

## Technical approach

Mirror `seed_cant_service_reasons_for_company`: new `seed_visit_reasons_for_company`, `PERFORM` from `handle_new_user` company_name branch, backfill `WHERE NOT EXISTS` reasons. UI empty state on `jobs/new`. Full SQL in `specs/KAN-289-default-visit-reasons/plan.md` under **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**.

## Rollback

- Restore `handle_new_user` from `20260621120000_cant_service_reasons.sql` body (or git history).
- `DROP FUNCTION seed_visit_reasons_for_company`.
- Leave backfilled rows unless Gabriel requests selective delete of default slugs.

## web-design-guidelines

Reuse existing form card; helper text under select; no new cards in nav; bilingual strings via next-intl.
