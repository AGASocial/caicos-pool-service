# KAN-212 — Admin portal UX quick fixes and UX tooling

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-212 |
| **Status** | Approved |
| **PR** | _(link when open)_ |

> Privacy: no customer data in this file. Details in Jira.

## Problem

Office staff already have too many options in the admin portal menu, and several labels, spacing bugs, and confirm dialogs make daily use harder than it should be. There is also no shared UX skill or required pre-coding UX analysis, so later tickets risk adding more menu items and inconsistent UI. This ticket ships the approved quick fixes and the tooling that every later ticket must follow. It does **not** implement the full new menu or the component kit (that is a follow-up). It ships before KAN-157 merges so that work can rebase on the label and layout changes.

## Análisis UX previo

- **Usuario y momento del día:** Owner, admin, or operations staff opening the admin portal in the morning (today's work) and moving between jobs, issues, reports, and plan/subscription during the day. Also the same people on a phone (375 px) between visits.
- **Job story:** Cuando abro el portal de oficina, quiero ver etiquetas claras, un menú agrupado sin ítems nuevos, y acciones de confirmación que no usen el diálogo nativo del navegador, para encontrar Hoy, Incidencias y Plan y suscripción sin fricción y sin miedo a borrar algo por error.
- **Flujo:** User signs in → lands on Hoy → uses the existing sidebar (now with section headers) or the user menu → opens Incidencias, Rendimiento, Reportes enviados, or a one-time job → destructive actions go through AlertDialog. Plan y suscripción is in the user menu for owner and admin, including on mobile.
- **Dónde vive en la navegación:** Existing routes stay as they are (`/dashboard`, `/open-issues`, `/reports`, `/reports/deliveries`, `/jobs`, `/jobs/new?dispatch=1` or current ad-hoc query, `/billing`, `/routes`, `/team`, `/properties`). Labels and section headers change; no new hrefs.
  - [x] **No agrega ítem al menú.**
- **Wireframe (texto):**

```
Desktop 1280
+------------------+----------------------------------------------+
| Cadenza          | Navbar                                        |
|                  | [PageHeader: title + description + actions]   |
| HOY              |                                               |
|  Hoy             | [clickable stat cards -> jobs/routes/...]     |
| OPERACIÓN        | [Incidencias card]        [Pendientes hoy]    |
|  Trabajos        |  ... rows                ... rows             |
|  Incidencias     |  Ver todo -> /open-issues                     |
|  Rutas           |                                               |
| CLIENTES         |  (no 48px gap: content pl matches sidebar)    |
|  Propiedades     |                                               |
| EQUIPO Y NÓMINA  |                                               |
|  Equipo          |                                               |
| REPORTES         |                                               |
|  Rendimiento     |                                               |
|  Reportes        |                                               |
|   enviados       |                                               |
| [user menu]      |                                               |
|  Perfil          |                                               |
|  Plan y          |                                               |
|   suscripción    |  (owner + admin; also in mobile user menu)    |
+------------------+----------------------------------------------+

Mobile 375: hamburger drawer, same section headers, Plan y
suscripción in the drawer user menu. Dashboard cards stack.
AlertDialog for cancel subscription, delete route, delete
payment method, delete message template.
```

- **Estados:** vacío / carga / error stay as each page already has them; this ticket does not invent new data states. Read-only follows existing free-plan / entitlement rules. AlertDialog cancel leaves data unchanged. Missing PageHeader is treated as a visual empty/inconsistent header and is fixed on every dashboard page.
- **Acciones masivas o destructivas:** The four native `confirm()` calls become shadcn AlertDialog (cancel subscription, delete route, delete payment method, delete message template). No bulk money action is added here. The cadenza-ux skill documents preview → confirm → result with undo (KAN-156 price-bulk) for later tickets.
- **Copy en / es:**
  - Dashboard → Today / Hoy
  - Open issues, Jobs with issues, Problemas abiertos, Trabajos con incidencias → Issues / Incidencias (user-visible labels and titles)
  - Billing (the Cadenza subscription entry) → Plan & subscription / Plan y suscripción
  - Reports (the performance page + nav) → Performance / Rendimiento
  - Report delivery (nav and page title) → Sent reports / Reportes enviados
  - Ad-hoc dispatch → One-time job / Trabajo puntual
- **¿Lo puede hacer el agente de operaciones?** Not in this ticket. The skill records that the agent opens from a global header button and Cmd/Ctrl-K into a side panel (KAN-202), never as a menu item.

### Criterios UX

- [ ] **AC-UX-1:** No new menu item. Existing items are grouped with section headers. Plan y suscripción stays in the user menu, not the sidebar.
- [ ] **AC-UX-2:** AlertDialog empty/cancel path leaves data unchanged; pages keep existing loading/empty/error treatment and use PageHeader.
- [ ] **AC-UX-3:** Screenshots (or Playwright) at 375 and 1280 px show no 48 px sidebar gap, no double dashboard padding, and Plan y suscripción visible on mobile for owner/admin.
- [ ] **AC-UX-4:** New AlertDialogs and section headers are keyboard accessible; icon-only controls keep aria-labels; visible focus is preserved.
- [ ] **AC-UX-5:** All listed renames exist in `en.json` and `es.json` and are used at every user-visible call site for those concepts. Destructive confirms use AlertDialog.

## Scope

### In scope

- Item 1 quick fixes (renames, section headers, Ver todo, gap and padding, owner+mobile plan link, clickable dashboard cards, AlertDialog, PageHeader).
- Item 3: vendor `web-design-guidelines` skill (with license/attribution) and new `cadenza-ux` skill.
- Item 4: mandatory Análisis UX previo in `specs/_template/spec.md` (this spec already includes it).
- Tests updated for renamed strings; lint, tsc, unit tests; local Playwright on Development with QA tenants only; e2e-media video; PR to develop then main.

### Non-goals

- New menu items, including Facturación al cliente (hidden until KAN-205) and the ops agent as a nav item.
- Implementing the full approved menu (tabs on Trabajos/Rutas, property detail tabs, component kit DataTable/EmptyState/Sheet/Command). Document the target in the skill only.
- Changing routes unless a rename is trivially safe (default: keep routes).
- KAN-157 feature work. Technician-app `confirm()` for deleting a photo is out of scope.
- Vercel production env vars, emails, real charges, Caicos customer data in the public repo.

## Requirements

1. Rename the listed labels in English and Spanish everywhere they show, without renaming unrelated invoice/problem-in-a-visit copy (e.g. leave invoice strings and "problems found on a visit" alone unless they are the listed nav/title phrases).
2. Group existing sidebar items under section headers in `Navigation.tsx` (Hoy, Operación, Clientes, Equipo y nómina, Reportes). Hide or omit header text when the sidebar is collapsed. Do not add hrefs.
3. Dashboard issues card "Ver todo" / "View all" goes to `/open-issues`.
4. Sidebar content offset matches sidebar width: `w-60` → `md:pl-60` (and collapsed `w-20` → `md:pl-20`). Remove the extra padding on the dashboard (`p-4 sm:p-8 pt-6` stacked on the layout's `p-6 md:p-8`).
5. Plan y suscripción is shown to `owner` and `admin` (not only `role==='admin'`) in the desktop user menu and the mobile user menu.
6. Hoy stat cards are clickable and go to `/jobs`, `/routes`, `/team`, and `/properties` respectively (team card remains hidden in the technician view).
7. Replace the four admin-portal `confirm()` / `window.confirm()` calls with shadcn AlertDialog. Add the shadcn component if it is missing.
8. Every page under `admin-portal/src/app/[locale]/(dashboard)/` uses `PageHeader` for its title/description instead of a one-off `h1` block. Detail/edit/new pages included. Auth and marketing pages are out of scope.
9. Copy the Vercel `web-design-guidelines` skill into `.cursor/skills/web-design-guidelines/` from https://github.com/vercel-labs/agent-skills/tree/main/skills/web-design-guidelines, keeping license and attribution. Create `.cursor/skills/cadenza-ux/SKILL.md` with the approved navigation (6 sections + Configuración), en/es glossary, components, states, responsive breakpoints, AA + keyboard, URL filters, preview/confirm/result + undo for money or bulk (KAN-156), PR checklist, no new menu item without SDD justification, and "run web-design-guidelines before every UI PR". The ops agent is a header button + Cmd/Ctrl-K side panel, not a menu item.
10. Update `specs/_template/spec.md` with the mandatory Análisis UX previo section and AC-UX-1…AC-UX-5.

## Acceptance criteria

- [x] **AC-1:** Listed labels are renamed in en and es at user-visible call sites; routes are unchanged.
- [x] **AC-2:** `Navigation.tsx` shows section headers and no new items; collapsed sidebar does not clip or overflow header text.
- [x] **AC-3:** Issues card "View all" goes to `/open-issues`; Hoy stat cards link to the matching list pages.
- [x] **AC-4:** No 48 px gap between sidebar and content; dashboard is not double-padded.
- [x] **AC-5:** Owner and admin see Plan y suscripción on desktop and mobile; other roles do not.
- [x] **AC-6:** The four admin-portal native confirms are AlertDialogs; cancel does nothing.
- [x] **AC-7:** Dashboard pages use `PageHeader`.
- [x] **AC-8:** Both skills exist in `.cursor/skills/`; vendor skill keeps license/attribution; template has Análisis UX previo.
- [x] **AC-9:** `lint`, `tsc --noEmit`, and unit tests pass in `admin-portal` (update tests that break on string changes).
- [x] **AC-10:** Local Playwright against Development, QA tenants only, screenshots at 375 and 1280, MP4 on `e2e-media` embedded in the PR. Vercel production is READY; `/login` and `/api/billing/plans` return 200.
- [x] **AC-UX-1 … AC-UX-5:** see Análisis UX previo

## Data model & API

No schema or API changes. Billing entitlements already distinguish owner/admin; this ticket only fixes the UI gate (`role==='admin'`).

## Edge cases

- Technician or operations users must not gain the Plan y suscripción link.
- Collapsed sidebar: section labels hidden; icons remain.
- Do not over-rename: invoice/historial de facturación strings, "problems found" on a visit, and technician-app photo confirm stay as they are.
- `goToDashboard` / similar CTAs should follow the Hoy rename where they are user-visible.
- KAN-157 and other worktrees must not be modified.

## AC → test traceability

| AC | Test file / name |
|----|------------------|
| AC-1, AC-UX-5 | i18n / Playwright assertions on Today, Issues, Performance, Sent reports, Plan & subscription, One-time job (and es equivalents) |
| AC-2, AC-UX-1 | Playwright or component coverage of section headers; no extra nav hrefs |
| AC-3 | Dashboard "View all" on the issues card → `/open-issues`; stat cards → list routes |
| AC-4, AC-UX-3 | 375 and 1280 screenshots; layout class `md:pl-60` |
| AC-5 | Owner/admin see the plan link on mobile and desktop; technician does not |
| AC-6, AC-UX-2, AC-UX-4 | AlertDialog is in the document for the four actions; Escape/cancel does not mutate |
| AC-7 | Pages render `PageHeader` (spot-check key pages + grep for leftover one-off `h1` title blocks) |
| AC-8 | Files exist under `.cursor/skills/` and `specs/_template/spec.md` contains Análisis UX previo |
| AC-9 | lint, tsc, jest |
| AC-10 | e2e-media video + smoke after deploy |

## As built

- **What shipped:** Admin portal UX quick fixes and UX tooling: Today/Hoy and the other approved en/es glossary labels; nav section headers (Hoy, Operación, Clientes, Equipo y nómina, Reportes) with no new menu items; sidebar offset `md:pl-60` / `md:pl-20` and dashboard double-padding removed; Plan y suscripción visible to owner and admin on desktop and mobile; clickable Hoy stat cards; shadcn AlertDialog replacing the four native confirms; PageHeader on dashboard pages; vendor `web-design-guidelines` skill (MIT, with attribution) and `cadenza-ux` skill; mandatory Análisis UX previo in `specs/_template/spec.md`. Also filled the KAN-203 flag-parser follow-up As built links (#71, `f7e05cf`, `dpl_7MP2g3uYU2heq9UfUB2sWyH4baRn`). No database migration. No new menu item. No Vercel production env var changes.
- **PR:** [#73](https://github.com/AGASocial/caicos-pool-service/pull/73) → `develop` (`d4b764a`); [#74](https://github.com/AGASocial/caicos-pool-service/pull/74) → `main` (`3a289c4`).
- **Production:** Vercel deploy `dpl_f1xm8f978zs3QWRxev6pXB3Avdyr` READY on `admin.cadenzaops.com`. Inspector: https://vercel.com/agasocial/cadenza.app/f1xm8f978zs3QWRxev6pXB3Avdyr
- **Smoke (2026-11-30, America/Chicago):** `GET /login` → 200 (HTML login); `GET /api/billing/plans` → 200 (6 plans).
- **E2E:** Local Playwright `e2e/kan-212-ux-quick-fixes.spec.ts` 5/5 against Development (QA tenants only). Video: https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-212-ux-quick-fixes.mp4 — screenshots `kan-212-375.png` and `kan-212-1280.png` on `e2e-media`.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-212
- **Notes / deltas from this spec:**
  - Routes were kept (not renamed).
  - AlertDialog was added by hand (`@radix-ui/react-alert-dialog`) rather than `shadcn add`, to avoid rewriting the lockfile and `button.tsx`.
  - Adding that dependency initially dropped `next-intl`'s nested `@swc/helpers@0.5.24` and broke CI `npm ci` on Node 20; the nested entry was restored (same break as KAN-203).
  - Pre-existing `transition-all` on `LayoutWrapper` was left in place (noted in PR #73).
  - Preview E2E on #73 failed only on the known flakes: `billing-dunning` grace banner, `billing-stripe` Free→Standard upgrade, and `full-flow` live status board. Those are not KAN-212 regressions.
  - `playwright.chrome.config.ts` (system Chrome) was used locally and was not committed.
  - The ops agent remains a header button + Cmd/Ctrl-K side panel, not a menu item.
  - Item 2 of the UX plan (full approved menu and component kit) stays out of scope and is documented as the target in `cadenza-ux`.
