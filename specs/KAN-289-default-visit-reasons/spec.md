# KAN-289 — Default visit types so one-off jobs can be created

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-289 |
| **Epic** | Admin portal / jobs |
| **Related** | Visit reasons migration `20260328140000_visit_reasons_job_source_route_stop_schedule.sql`; cant-service seed pattern `20260621120000_cant_service_reasons.sql`; [KAN-281](https://agasocial.atlassian.net/browse/KAN-281) guided onboarding (company already exists before wizard); [KAN-157](https://agasocial.atlassian.net/browse/KAN-157) ad-hoc jobs |
| **Status** | Approved by Gabriel (Dec 15 2026) — **code-only** (no shared-DB migration in this approval) |
| **PR** | _(this branch)_ |
| **OpenSpec** | `openspec/changes/kan-289-default-visit-reasons/` |

> Privacy: no customer or staff data. Demo tenant where the bug was found is not named; do not copy its rows.
> No secrets. This branch adds **no app code, no migrations applied, no DB / Vercel / production writes**.

## What exists today (inventory)

| Piece | Today | Gap |
|-------|-------|-----|
| **Table** | `cadenza_visit_reasons` (per company: `slug`, `label`, `sort_order`, `is_active`). FK `cadenza_service_jobs.visit_kind_id`. RLS: company SELECT; owner/admin ALL. | Schema OK. |
| **Original seed** | Migration `supabase/migrations/20260328140000_visit_reasons_job_source_route_stop_schedule.sql` backfilled **existing** companies and extended `handle_new_user()` to insert 7 defaults on signup. | Later migrations **replaced** `handle_new_user` without that insert. |
| **Regression** | `20260614000000_add_email_confirmed_at_to_profiles.sql` rewrote `handle_new_user` (email_confirmed_at) — **no** visit-reason seed. `20260621120000_cant_service_reasons.sql` rewrote it again and calls `seed_cant_service_reasons_for_company` only. | **Every company created after those rewrites** has **zero** visit reasons. |
| **Stale docs** | `docs/schema.sql` still shows visit-reason insert inside `handle_new_user` — does not match production function body. | Misleading for implementers. |
| **Company creation** | Signup `POST /api/auth/register` with `company_name` → Auth user metadata → trigger `handle_new_user` inserts `cadenza_companies` + owner profile. KAN-281 wizard runs **after** company exists; it does not seed visit reasons. | No other app path inserts visit reasons on create. |
| **API list** | `GET /api/visit-reasons` (`admin-portal/src/app/api/visit-reasons/route.ts`) — active rows, `private, s-maxage=3600`. No POST. | Empty list for affected companies; CDN/edge cache can keep empty for up to 1h after a backfill. |
| **Form** | `admin-portal/src/app/[locale]/(dashboard)/jobs/new/page.tsx` — loads `/api/visit-reasons`. In `?mode=dispatch` (Trabajo puntual), Visit type is **required** (`visitKindRequired`); options = API rows. Placeholder key `visitKindPlaceholder` still says “Optional” / “Opcional”. | Empty `<select>` → cannot submit. Non-dispatch create also shows the field but does not require it. |
| **Jobs API** | `POST /api/jobs` accepts optional `visit_kind_id`; validates it belongs to the company when set. Does **not** require it server-side for `ad_hoc`. | Client-only hard requirement in dispatch mode. |
| **Management UI** | No Settings / catalog page for visit reasons. RLS allows owner/admin manage, but no admin-portal screen or POST route. | Inline “create type” would need new API+UI; not available today. |

## Problem

Office users cannot create a **one-time job** (Trabajo puntual / `jobs/new?mode=dispatch`) when the company has no visit types: the required **Tipo de visita** dropdown has no options. This hits every company created after `handle_new_user` stopped seeding `cadenza_visit_reasons` (likely all new signups). Older companies that received the original migration backfill are fine unless someone deleted all reasons.

## Scope

### In scope

- Restore **default visit reasons on company creation** (same 7 slugs/labels as the original migration).
- **Backfill** companies that currently have **zero** visit reasons (idempotent; do not duplicate for companies that already have any).
- Dispatch form **empty / loading / error** UX when the list is still empty (en/es), **without** a new sidebar item.
- Update `docs/schema.sql` (and any comment) so `handle_new_user` documentation matches the restored behavior.
- Tests that prove new companies get defaults and dispatch can select a type.

### Non-goals

- Applying SQL from this docs branch (Gabriel approves + runs on shared DB).
- Full visit-type CRUD settings page or new admin menu item.
- Making visit type optional for Trabajo puntual (rejected — see decisions).
- Renaming or i18n of stored catalog **labels** for companies that already have English seeds (labels are company data, not next-intl).
- Changing job billing / priced extras / route-generated jobs (`visit_kind_id` null for route jobs stays as today).

## Análisis UX previo

### Usuario y momento

**Owner / admin / operations** creating a one-off visit from Jobs → Trabajo puntual (or Create job). Early life of a new company (post-signup / post-wizard). Not technicians.

### Job story

When I schedule a one-time visit, I want a ready list of visit types (repair, warranty, …), so that I can save the job without leaving the form to invent catalog data.

### Flujo

1. User opens `/[locale]/jobs/new?mode=dispatch` (existing entry points; no new nav).
2. Form loads properties, team, and visit reasons.
3. **After fix:** Visit type select shows the seven defaults (or the company’s customized set). User picks one, fills property + date, saves → job detail.
4. **If still empty (edge):** inline empty message explains types are missing; submit stays blocked with clear copy (not a blank validation only). No new menu — recovery is seed/backfill (ops), not a Settings hunt in this ticket.

### Dónde vive en la navegación

- Existing **Jobs → Trabajo puntual / Create job** only.
- **No new admin-portal menu item**, no new Settings section in this ticket.

### Wireframe (texto)

1280 px — dispatch form (existing card):

```
Trabajo puntual
Programa una visita puntual…

  [ Filter by route … ]

  Propiedades *     [ select ]
  Miembro del equipo [ select ]
  Tipo de visita *  [ Routine service ▾ ]   ← populated after seed
  Fecha / hora …
  [ Guardar ]
```

Empty edge (after load, zero reasons):

```
  Tipo de visita *
  [ — Opcional — ]     (no other options)
  ⚠ No hay tipos de visita para esta empresa.
    Vuelve a intentar en unos minutos o contacta soporte.
  [ Guardar ] disabled or submit shows visitKindRequired / empty catalog message
```

375 px: same single column; message under the select.

### Empty, loading, error, and other states

| State | What the user sees |
|-------|--------------------|
| **Loading** | Form visible; visit select may briefly show only placeholder until `/api/visit-reasons` returns (keep existing pattern; optional small muted “Loading…” only if already used on page). |
| **Empty (0 reasons)** | Select has no reason options; destructive/amber helper under field; cannot complete dispatch until reasons exist. |
| **Error (API fail)** | Select empty; same helper or generic load error; do not claim “required choice” alone. |
| **Success** | ≥1 options; required star; save navigates to `/jobs/[id]` as today. |
| **Non-dispatch create** | Field remains optional (no `*`); empty catalog does not block create without visit type. |

### Copy (en / es)

| Key | en | es |
|-----|----|----|
| `visitKind` (existing) | Visit type | Tipo de visita |
| `visitKindRequired` (existing) | Choose a visit type for the one-time job. | Elige un tipo de visita para el trabajo puntual. |
| `visitKindPlaceholder` | Change to **Select a type** / **Elige un tipo** when dispatch requires it; keep softer wording for non-dispatch if needed | See open questions |
| `visitKindsEmpty` (new) | No visit types are set up for this company yet. Try again shortly or contact support. | Aún no hay tipos de visita para esta empresa. Vuelve a intentarlo en breve o contacta soporte. |

Default **catalog labels** (stored in DB, English — match original seed):

| slug | label |
|------|-------|
| `routine` | Routine service |
| `repair` | Repair |
| `warranty` | Warranty |
| `opening` | Opening |
| `quote` | Quote / estimate |
| `callback` | Callback |
| `other` | Other |

### UX acceptance criteria

- [ ] **AC-UX-1:** Flow stays on existing `/jobs/new` (dispatch and non-dispatch); no new sidebar item.
- [ ] **AC-UX-2:** Navigation location unchanged (Jobs only).
- [ ] **AC-UX-3:** Text wireframe above matches shipped layout (single composition, field order unchanged).
- [ ] **AC-UX-4:** Empty / loading / error states as table; empty catalog is explicit, not a silent blank select.
- [ ] **AC-UX-5:** en/es keys above; required indicator only in dispatch mode.

## Requirements

1. **Signup seed:** Creating a company via `handle_new_user` (company_name path) MUST insert the seven default visit reasons (idempotent `ON CONFLICT DO NOTHING` on `(company_id, slug)`), mirroring `seed_cant_service_reasons_for_company`.
2. **Backfill:** One-time SQL MUST insert the same defaults for every company with **count = 0** visit reasons. Companies that already have ≥1 reason are untouched.
3. **Dispatch usability:** After seed/backfill (and cache TTL), dispatch form MUST show selectable visit types so a job can be created with `visit_kind_id` set.
4. **Empty UX:** If GET returns `[]`, show `visitKindsEmpty` (en/es) under the field.
5. **No new menu:** Do not add navigation entries for visit-type management in this ticket.
6. **Docs:** `docs/schema.sql` `handle_new_user` body MUST document visit-reason + cant-service seeding consistently with migrations.

## Acceptance criteria → tests

| AC | Requirement | Test |
|----|-------------|------|
| **AC-1** | New company from signup trigger gets exactly the 7 default slugs (or at least those seven present) | SQL/integration or trigger unit against test DB; or e2e company create → `GET /api/visit-reasons` length ≥ 7 |
| **AC-2** | Backfill inserts defaults only for companies with zero reasons; companies with existing reasons unchanged | Migration/SQL test or documented dry-run count query (Gabriel) |
| **AC-3** | `handle_new_user` still seeds cant-service reasons and sets `email_confirmed_at` (no regression) | Compare function body / existing cant-service e2e smoke |
| **AC-4** | Dispatch mode with seeded reasons: user can select a type and `POST /api/jobs` succeeds with `visit_kind_id` | Playwright or unit+API; reuse patterns from `e2e/priced-extras.spec.ts` |
| **AC-5** | Dispatch with empty reasons: empty copy visible; client still blocks submit without a type | Component/e2e |
| **AC-6** | Non-dispatch create remains usable without visit type | Existing jobs create path |
| **AC-7** | No new sidebar/menu item | Nav snapshot / manual AC-UX-1 |
| **AC-8** | RLS unchanged: users only see/manage own `company_id` reasons | Policy review; optional RLS test |

## Open questions (each with recommendation)

1. **Seed only vs seed + inline create vs make optional?**  
   **Recommend: seed + backfill (required) + empty-state copy. Defer inline create.** Making the field optional for Trabajo puntual weakens billing/history semantics the UI already treats as required. Inline create needs POST API + validation with no management screen — follow-up if Gabriel wants self-serve catalog edits.  
   **Decision (impl approval Dec 15 2026):** Keep field required. Ship **code-only ensure** on `GET /api/visit-reasons` (insert defaults via existing table + RLS when empty) + empty-state copy. DB trigger/backfill SQL stays in `plan.md` — **not applied** under this approval.

2. **Spanish labels in the seed?**  
   **Recommend: keep English labels** identical to the original migration so mixed fleets stay consistent; companies can rename later if a settings UI ships. Slugs stay English.  
   **Decision:** Accepted — English labels/slugs.

3. **Fix via migration rewriting `handle_new_user` vs app-only insert after company create?**  
   **Recommend: DB helper + call from `handle_new_user`**, same as cant-service. App-only misses any path that inserts companies without going through portal code (trigger is the source of truth).  
   **Decision (impl approval override):** **App-only ensure** for this PR (no shared-DB migration). Optional trigger SQL remains documented for Gabriel if permanent signup seed is wanted later.

4. **Visit-reasons edge cache after backfill?**  
   **Recommend: accept up to 1h `s-maxage` OR bump cache bust / lower TTL in the same implementation PR if empty responses were cached. Document “wait or hard-refresh” in empty copy if TTL kept.**  
   **Decision:** Accepted — after seed use `no-store`; otherwise shorter `s-maxage=60`.

5. **Should wizard mention visit types?**  
   **Recommend: no** — invisible seed is enough; wizard already crowded (KAN-281).  
   **Decision:** Accepted — no wizard change.

## Data model & API

- No new tables/columns.
- Function `seed_visit_reasons_for_company(p_company_id uuid)` (new), called from `handle_new_user` after company insert.
- Backfill: `INSERT … SELECT` for companies with no rows in `cadenza_visit_reasons`.
- `GET /api/visit-reasons` unchanged contract; may gain cache-tag invalidation later (optional).

## Edge cases

- Company with **some** custom reasons and missing defaults: backfill skips (count > 0). Follow-up only if product wants “ensure slug set” upsert — **out of scope**; recommend leave as-is.
- Soft-deleted / `is_active = false` only rows: count > 0 → no backfill; form filters `is_active = true` → still empty. **Recommend:** treat “zero **active** reasons” in a follow-up if seen; primary bug is zero rows.
- Concurrent signup: `ON CONFLICT DO NOTHING` on unique `(company_id, slug)`.

## Migration / shared DB

**Yes — migration + one-time backfill on the shared DB.** SQL, rollback, and RLS notes live in `plan.md` under **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**. Do not run from this docs branch.

## Non-goals / costs

- **Monthly cost:** $0.
- **Vercel / Stripe / Jira:** untouched.

## As built

Shipped in PR https://github.com/AGASocial/caicos-pool-service/pull/145 (squash `9d6a750`); released to main via https://github.com/AGASocial/caicos-pool-service/pull/149 (merge `faf720f`).

- Code-only ensure: `admin-portal/src/lib/default-visit-reasons.ts` + `GET /api/visit-reasons` / form-data.
- Empty UX: `visitKindsEmpty` + dispatch placeholder keys (en/es).
- **No migration applied.** Optional trigger/backfill SQL remains in `specs/KAN-289-default-visit-reasons/plan.md` (REQUIERE APROBACIÓN DE GABRIEL).
- Tests: `default-visit-reasons.test.ts`, visit-reasons route + i18n.
- Screenshots: e2e-media `kan-289/`.
- OpenSpec archived → `openspec/specs/visit-reasons`.
