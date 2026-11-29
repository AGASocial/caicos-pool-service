# KAN-213 — Admin portal: new navigation and information architecture

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-213 |
| **Status** | Approved — 29 Nov 2026 (Gabriel, via Cadenza) |
| **PR** | Docs: https://github.com/AGASocial/caicos-pool-service/pull/67 (product-code PR only after KAN-212 and KAN-214) |
| **Siblings** | [KAN-214](https://agasocial.atlassian.net/browse/KAN-214) component kit (blocks this ticket); [KAN-215](https://agasocial.atlassian.net/browse/KAN-215) preview/confirm/result flow; [KAN-212](https://agasocial.atlassian.net/browse/KAN-212) quick fixes (blocks this ticket) |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |

> Privacy: no customer data in this file. Details in Jira.
> [ ] **No agrega ítem al menú** beyond the information architecture Gabriel already approved on 29 Nov 2026. Future features (Cotizaciones, Nómina, Facturación al cliente, etc.) appear in this map as hidden placeholders and only become visible when their own ticket ships, with that justified in that ticket's SDD.

## Análisis UX previo

### Usuario y momento del día

- **Primary user:** office staff (`owner`, `admin`, `operations`) in the admin portal. Typical moments: early morning (7–9 AM local) checking Hoy — who is en route, what is still pending, which incidencias need a call — and mid-morning / afternoon running jobs, routes, properties and (later) payroll or invoices.
- **Secondary user:** a `technician` who opens the portal (rare; most work is in the technician app). They only need Hoy, their jobs, property context, and their own profile.
- **Not a user of this chrome:** customers. The customer portal is [KAN-207](https://agasocial.atlassian.net/browse/KAN-207) and is invited from a property-detail action, not from this menu.

### Job story

- Cuando llego a la oficina por la mañana, quiero ver en un solo lugar el tablero en vivo, lo pendiente de hoy y las incidencias, para decidir a quién llamo primero sin recorrer un menú plano de ocho ítems.
- Cuando estoy en medio de la operación, quiero encontrar Trabajos, Rutas y (más adelante) Cotizaciones juntos, para no saltar entre secciones que hoy están mezcladas con reportes y propiedades.
- Cuando abro una propiedad, quiero química, equipo, precios y reportes enviados en pestañas, y invitar al portal como una acción, para no añadir más entradas al menú.
- Cuando quiero preguntarle algo al agente de operaciones, quiero un botón siempre visible en el encabezado o Cmd/Ctrl-K, para no buscar un ítem de menú.

### Flujo

1. Sign in → land on **Hoy** (`/dashboard`).
2. Scan the live board, the pending-today card, and the incidencias card. "Ver todo" on incidencias goes to `/open-issues` (already required by KAN-212).
3. To work a job, route, or (later) a quote → **Operación**.
4. To look up or price a property → **Clientes → Propiedades**. Bulk price and import are actions on that list, not menu items. Detail work happens in tabs.
5. To manage people or (later) payroll → **Equipo y nómina**.
6. After [KAN-205](https://agasocial.atlassian.net/browse/KAN-205) ships → **Facturación al cliente** appears as a section.
7. To review performance or delivery logs → **Reportes**.
8. Company vs personal settings live under **Configuración** at the bottom of the sidebar, kept visually separate.
9. At any time, office roles can open the ops agent from the header button or Cmd/Ctrl-K. The panel is a Sheet; it is not a sidebar item ([KAN-202](https://agasocial.atlassian.net/browse/KAN-202)).

### Dónde vive en la navegación

The work of *this* ticket *is* the navigation. It implements the approved IA; it does not add a feature that needs a new leftover item. Hidden placeholders listed below are not shown until their feature ticket ships.

---

## Problem

The admin-portal sidebar is a flat list of eight items (`Navigation.tsx` on `develop`): Dashboard, Reports, Report deliveries, Jobs, Open issues, Routes, Team, Properties. Billing and settings are buried in the user-footer dropdown, and billing is shown only when `role === 'admin'` and only on desktop (KAN-212 starts to fix that). The header (`Navbar.tsx`) is empty on desktop. Gabriel approved a grouped menu of six sections plus Configuración, with the ops agent in the header, because the current menu already has too many options and will get worse as KAN-158–160 and KAN-205–211 land.

## Scope

### In scope

- Regroup the sidebar and header to the approved IA, after KAN-212 (renames, section-header support, 48 px gap, owner billing visibility, PageHeader, AlertDialog).
- Keep existing routes wherever they still make sense; add redirects only when a URL has to move.
- Hide future section items until their tickets ship (no dead 404 links in the menu).
- Role-based visibility (see below).
- Header slot for the ops-agent button and Cmd/Ctrl-K. KAN-202 owns the panel, tools, and kill switch; this ticket only reserves the chrome and must not add an agent menu item.
- en/es labels for every new section, item, tab and action.
- Tabs on Trabajos and Rutas, and a tabbed property detail shell (content of unbuilt tabs is a short "coming soon" / hidden tab — see decisions).

### Non-goals

- KAN-212 quick fixes, skills, and the SDD-template UX section.
- Building feature pages: live-board completion (KAN-64), payroll (KAN-158), exceptions (KAN-159), Excel import (KAN-160), ops-agent chat (KAN-202), customer invoicing (KAN-205), quotes (KAN-206), customer portal (KAN-207), chemistry (KAN-208), SMS (KAN-209), route map (KAN-210), equipment/shopping list (KAN-211).
- A Catálogo product. No catalog ticket is created in this pass. Catálogo comes later together with [KAN-205](https://agasocial.atlassian.net/browse/KAN-205); `/invoices/catalog` is reserved as a future placeholder and is out of this ticket's implementation scope.
- Migrating every list to DataTable (KAN-214) or extracting the price-bulk confirm flow (KAN-215), except this ticket may *use* Tabs/Sheet/Command once KAN-214 has landed.
- Changing Vercel production env vars. No customer-facing email. No Caicos customer data in the repo.

---

## Current navigation (as of `develop`)

Source: `admin-portal/src/components/Navigation.tsx`, `LayoutWrapper.tsx`, `Navbar.tsx`, `lib/entitlements.ts`, `components/settings/SettingsNav.tsx`.

**Sidebar (flat, no sections today; KAN-212 adds headers but no new items):**

| Current href | Resource gate | After KAN-212 label (es / en) |
|--------------|---------------|-------------------------------|
| `/dashboard` | `dashboard.view` | Hoy / Today |
| `/reports` | `report.view` | Rendimiento / Performance |
| `/reports/deliveries` | `report.view` | Reportes enviados / Sent reports |
| `/jobs` | `job.view` | Trabajos / Jobs |
| `/open-issues` | `follow_up.view` | Incidencias / Issues |
| `/routes` | `route.view` | Rutas / Routes |
| `/team` | `team.view` | Equipo / Team |
| `/properties` | `property.view` | Propiedades / Properties |

**User-footer dropdown (not in the sidebar list):**

- `/settings` — Mi perfil (all signed-in roles). Settings subnav also has `/settings/preferences` (all roles) and, for office roles, `/settings/templates`, `/settings/customer-reports`, `/settings/trash`.
- `/billing` — Cadenza plan (today: `role === 'admin'` and desktop only; KAN-212: owner + admin, including mobile). Also `/billing/plans`.

**Other app routes that stay out of the main sidebar:** `/jobs/new`, `/jobs/[id]`, `/properties/new`, `/properties/[id]`, `/properties/[id]/edit`, `/properties/price-bulk`, `/routes/new`, `/routes/[id]`, `/team/invite`, `/onboarding`, `/wizard`, auth and payment-return pages.

**Header today:** mobile hamburger + wordmark only. No agent button, no command palette.

**Entitlements today:** `owner` / `admin` / `operations` have all resources. `technician` has `dashboard.*`, `job.view`, `property.view`, `settings.view`, `settings.edit` — so they already do **not** see reports, open-issues, routes, or team.

---

## Proposed information architecture

### Sidebar — desktop (≥768 px)

Section labels are uppercase / muted, not clickable. Configuración is pinned to the bottom of the sidebar, above the user chip. Items marked *(hidden until …)* are omitted from the DOM, not shown disabled, until that ticket ships.

```
┌─────────────────────────────────────────┐
│  [Cadenza wordmark]                     │
├─────────────────────────────────────────┤
│  HOY                        Today       │
│    ◉ Hoy                    /dashboard  │
│    △ Incidencias            /open-issues│
│                                         │
│  OPERACIÓN                  Operations  │
│    ☐ Trabajos               /jobs       │
│    ☐ Rutas                  /routes     │
│    ☐ Cotizaciones           /quotes     │
│         (hidden until KAN-206)          │
│                                         │
│  CLIENTES                   Customers   │
│    ☐ Propiedades            /properties │
│                                         │
│  EQUIPO Y NÓMINA            Team & pay  │
│    ☐ Equipo                 /team       │
│    ☐ Nómina                 /payroll    │
│         (hidden until KAN-158)          │
│                                         │
│  FACTURACIÓN AL CLIENTE     Cust. bill. │
│         (entire section hidden          │
│          until KAN-205)                 │
│    ☐ Facturas y AutoPay     /invoices   │
│    ☐ Excepciones            /invoices/exceptions │
│    ☐ Catálogo               /invoices/catalog    │
│         (future, with KAN-205; no       │
│          catalog ticket in this pass;   │
│          out of this ticket's scope)    │
│                                         │
│  REPORTES                   Reports     │
│    ☐ Rendimiento            /reports    │
│    ☐ Reportes enviados      /reports/deliveries │
│                                         │
│            ── scroll break ──           │
│  CONFIGURACIÓN              Settings    │
│    ☐ Empresa                /settings/company │
│    ☐ Plan y suscripción     /billing    │
│         (owner + admin only)            │
│    ☐ Mi perfil              /settings   │
│                                         │
│  v x.y.z                                │
├─────────────────────────────────────────┤
│  (avatar)  First name                   │
│            role                         │
│    dropdown: language, sign out         │
│    (settings + billing move out of the  │
│     dropdown and into Configuración)    │
└─────────────────────────────────────────┘
```

Collapsed desktop sidebar (`w-20`): section labels are hidden; only icons remain, with `title` / tooltip = the es or en label.

### Sidebar — mobile (<768 px)

Hamburger in the header opens the same IA in a left drawer (`w-60`), including Configuración and the user chip. Plan y suscripción is visible here for owner and admin (KAN-212 already requires this). Tapping a link closes the drawer.

```
┌─────────────────────────────────────────┐
│  [wordmark]                      ✕     │
├─────────────────────────────────────────┤
│  HOY                                    │
│    Hoy                                  │
│    Incidencias                          │
│  OPERACIÓN                              │
│    Trabajos                             │
│    Rutas                                │
│    (Cotizaciones when shipped)          │
│  …same sections as desktop…             │
│  CONFIGURACIÓN                          │
│    Empresa                              │
│    Plan y suscripción (owner/admin)     │
│    Mi perfil                            │
├─────────────────────────────────────────┤
│  (avatar) First name                    │
│  language · sign out                    │
└─────────────────────────────────────────┘
```

### Header — desktop and mobile

```
┌──────────────────────────────────────────────────────────────┐
│ ☰ (mobile only)  [wordmark, mobile only]                     │
│                                                              │
│                    [ 🔍  Ask Cadenza     ⌘K ]   (office only)│
└──────────────────────────────────────────────────────────────┘
```

- The control is a single button in the header, right-aligned. Label (approved 29 Nov 2026): es "Preguntar a Cadenza" / en "Ask Cadenza". Icon: search or sparkles. Shortcut hint: ⌘K on macOS, Ctrl+K otherwise, also announced for screen readers. KAN-202 uses the same label.
- Click or Cmd/Ctrl-K opens a right-hand **Sheet** (KAN-214 / KAN-202). Escape and the Sheet close button dismiss it.
- Visible only to `owner`, `admin`, `operations`, and only when KAN-202's kill switch allows the button to show. Technicians never see it. If KAN-202 has not shipped yet, the header reserves the slot but the button is not rendered (no dead control).
- This is **not** a sidebar item.

### Hoy page content (`/dashboard`)

Not a new route. Three regions, top to bottom (or a 3-card row at 1280 px, stacked at 375 px):

1. **Tablero en vivo** — existing `LiveStatusBoard` / [KAN-64](https://agasocial.atlassian.net/browse/KAN-64). If the full board is still in progress, show whatever is already in production; do not add a second live-board page.
2. **Pendientes** — today's still-open work (jobs not completed / visits incomplete). This is a **card on Hoy**, not a sidebar item and not a new route. "Ver todo" goes to `/jobs` (tab Todos, filtered to today if a date filter already exists; otherwise the jobs list).
3. **Incidencias** — summary card. "Ver todo" goes to `/open-issues` (KAN-212).

### Trabajos tabs (`/jobs?tab=`)

| Tab (es / en) | Query | Meaning |
|---------------|-------|---------|
| Todos / All | `?tab=all` (default) | Full jobs list |
| Con problemas / With problems | `?tab=issues` | Jobs that have an open issue. **This is not** `/open-issues` (the follow-up inbox, which stays Incidencias / Issues). The tab uses a different label so the two surfaces are not confused. The query key stays `issues`. |
| Por técnico / By technician | `?tab=technician` | Grouped or filterable by technician |

Default `/jobs` with no query opens Todos. KAN-157 extras stay inside the job detail, never in the menu.

### Rutas tabs (`/routes?tab=`)

| Tab (es / en) | Query | Meaning |
|---------------|-------|---------|
| Lista / List | `?tab=list` (default) | Current routes list |
| Mapa / Map | `?tab=map` | Hidden or omitted until [KAN-210](https://agasocial.atlassian.net/browse/KAN-210) ships. After it ships, the tab is shown; deep links to `?tab=map` before then redirect to `?tab=list`. |

### Propiedades

List `/properties` primary actions (not sidebar items):

- **Precios masivos / Bulk prices** → `/properties/price-bulk` (exists, KAN-156). Uses the shared confirm flow once KAN-215 lands.
- **Importar / Import** → hidden until [KAN-160](https://agasocial.atlassian.net/browse/KAN-160). Then a list action, still not a menu item.

Property detail `/properties/[id]?tab=`:

| Tab (es / en) | Query | When it appears |
|---------------|-------|-----------------|
| Resumen / Overview | `?tab=overview` (default) | Now (current detail body) |
| Química / Chemistry | `?tab=chemistry` | Hidden until [KAN-208](https://agasocial.atlassian.net/browse/KAN-208) |
| Equipo y filtros / Equipment & filters | `?tab=equipment` | Hidden until [KAN-211](https://agasocial.atlassian.net/browse/KAN-211). Confirmed 29 Nov 2026: the tab label stays "Equipo y filtros" / "Equipment & filters" even though KAN-211 is the shopping list + last filter cleaning, not a full equipment registry. |
| Precios / Prices | `?tab=prices` | Now, office roles only (KAN-156 amounts + history) |
| Reportes enviados / Sent reports | `?tab=deliveries` | Now, office roles: property-scoped view of existing delivery-log data. If a property-scoped view is not ready, hide the tab and keep the global `/reports/deliveries`. |

**Invitar al portal / Invite to portal** is a primary action on the detail header, not a tab and not a menu item. Hidden until [KAN-207](https://agasocial.atlassian.net/browse/KAN-207).

### Configuración — personal vs company

Today `/settings` *is* the profile form, and company pages (templates, customer reports, trash) hang off the same inner nav. This ticket splits them in the **sidebar**:

| Sidebar item | es / en | Route | Who |
|--------------|---------|-------|-----|
| Empresa | Empresa / Company | `/settings/company` (new hub that lists or embeds the company pages) | office roles |
| Plan y suscripción | Plan y suscripción / Plan & subscription | `/billing` | owner + admin only (not operations, not technician) |
| Mi perfil | Mi perfil / My profile | `/settings` (existing profile) + `/settings/preferences` remains a subpage of Mi perfil | all roles |

Existing company URLs stay: `/settings/templates`, `/settings/customer-reports`, `/settings/trash`. SMS settings from [KAN-209](https://agasocial.atlassian.net/browse/KAN-209) and portal company settings join the Empresa hub when those tickets ship. The footer dropdown no longer duplicates these links (language and sign out stay there).

---

## Route map (old → new) and redirects

Locale prefix (`/en`, `/es`) is unchanged; paths below are the logical routes.

| Current path | New path | Redirect? | Notes |
|--------------|----------|-----------|-------|
| `/dashboard` | `/dashboard` | No | Home of Hoy. Keep URL. |
| `/open-issues` | `/open-issues` | No | Now under the Hoy section. |
| `/jobs` | `/jobs?tab=all` | Optional: none required | Tabs are query-only. |
| `/jobs/new`, `/jobs/[id]` | same | No | Extras (KAN-157) stay on the job. |
| `/routes` | `/routes?tab=list` | No | |
| `/routes?tab=map` (before KAN-210) | `/routes?tab=list` | Yes | Avoid a blank tab. |
| `/routes/new`, `/routes/[id]` | same | No | |
| `/properties` | `/properties` | No | |
| `/properties/price-bulk` | `/properties/price-bulk` | No | Action, not a menu item. |
| `/properties/[id]` | `/properties/[id]?tab=overview` | No | |
| `/properties/new`, `/properties/[id]/edit` | same | No | |
| `/team` | `/team` | No | Relabeled Equipo. |
| `/team/invite` | `/team/invite` | No | |
| `/reports` | `/reports` | No | Relabeled Rendimiento (KAN-212). |
| `/reports/deliveries` | `/reports/deliveries` | No | Relabeled Reportes enviados (KAN-212). |
| `/settings` | `/settings` | No | Becomes the Mi perfil destination. |
| `/settings/preferences` | `/settings/preferences` | No | Stays under Mi perfil. |
| `/settings/templates` | `/settings/templates` | No | Linked from Empresa. |
| `/settings/customer-reports` | `/settings/customer-reports` | No | Linked from Empresa (portal-related). |
| `/settings/trash` | `/settings/trash` | No | Linked from Empresa. |
| — | `/settings/company` | New | Company hub. |
| `/billing`, `/billing/plans` | same | No | Cadenza SaaS plan only. Never used for customer invoices. |
| — | `/quotes` | New, hidden until KAN-206 | |
| — | `/payroll` | New, hidden until KAN-158 | |
| — | `/invoices` | New, hidden until KAN-205 | Customer invoices + AutoPay. |
| — | `/invoices/exceptions` | New, hidden until KAN-205 and used by KAN-159 | |
| — | `/invoices/catalog` | Reserved for later, with KAN-205 | Out of this ticket. No catalog ticket now. The Facturación section stays hidden until KAN-205. |
| `/onboarding`, `/wizard`, `/auth/*` | same | No | Not in the main menu. |

No existing bookmark should 404. If a future ticket really must rename a path, it adds a redirect in *that* ticket's SDD.

---

## Role visibility

| Item | owner | admin | operations | technician |
|------|:-----:|:-----:|:----------:|:----------:|
| Hoy (`/dashboard`) | yes | yes | yes | yes |
| Incidencias (`/open-issues`) | yes | yes | yes | no (`follow_up`) |
| Trabajos | yes | yes | yes | yes (view) |
| Rutas | yes | yes | yes | no |
| Cotizaciones (when shipped) | yes | yes | yes | per KAN-206 (likely create from the app, office list here) |
| Propiedades | yes | yes | yes | yes (view; no prices, no bulk, no import) |
| Equipo | yes | yes | yes | no |
| Nómina (when shipped) | yes | yes | yes | no |
| Facturación al cliente section | yes | yes | yes | no |
| Rendimiento, Reportes enviados | yes | yes | yes | no |
| Empresa | yes | yes | yes | no |
| Plan y suscripción | yes | yes | **no** | no |
| Mi perfil | yes | yes | yes | yes |
| Ops-agent header button | yes | yes | yes | no |

Technicians therefore see: **Hoy, Trabajos, Propiedades, Mi perfil**. This matches today's entitlements (dashboard, job.view, property.view, settings). Do not loosen technician entitlements in this ticket.

`operations` can see operational and company settings but not Cadenza billing (`/billing`), consistent with KAN-212's "owner and admin" rule even though `billing.view` is currently granted to all office roles in `entitlements.ts`. This ticket should hide the link for operations; tightening the entitlement itself can be a small part of this ticket or left to a follow-up — called out in decisions.

---

## States

### Loading

- Sidebar and header render immediately from the session already in memory (same as today). If the profile/role has not loaded yet, show a slim Skeleton for the nav list (KAN-214) rather than flashing the full office menu and then shrinking it.
- Page bodies use the kit Skeleton / existing `loading-state.tsx`, not a blank main column.

### Empty

- Hoy cards: "No hay técnicos en ruta" / "No technicians on the road"; "Nada pendiente hoy" / "Nothing pending today"; "No hay incidencias abiertas" / "No open issues", each with a link to the natural next action (jobs, or none if truly clear).
- A section with zero visible items (for example Facturación hidden, or a technician) is omitted entirely, including its header.
- Lists (jobs, properties, routes) keep their own empty states; after KAN-214 they use EmptyState.

### Error

- A failed session/role load: header + a page-level error with Retry, not a broken sidebar.
- Unauthorized deep link (technician opens `/billing` or `/open-issues`): 403 / existing entitlement gate, not a menu item they can click.
- Hidden-until-shipped routes typed by hand: 404 or a short "available soon" page, not a menu link.

### Destructive / bulk / money

- No new destructive action in this ticket.
- Precios masivos and future import / payroll / invoicing use the shared preview → confirm → result flow ([KAN-215](https://agasocial.atlassian.net/browse/KAN-215)), modeled on KAN-156, with undo when the API can reverse a batch.

### Ops agent

- KAN-202 defines empty (new thread), loading (streaming), error, cost-cap and kill-switch states. This ticket only guarantees the button is absent when the user must not see it.

---

## en / es labels

| Key | es | en |
|-----|----|----|
| section.today | Hoy | Today |
| nav.today | Hoy | Today |
| nav.issues | Incidencias | Issues |
| section.operations | Operación | Operations |
| nav.jobs | Trabajos | Jobs |
| jobs.tab.all | Todos | All |
| jobs.tab.withProblems | Con problemas | With problems |
| jobs.tab.byTechnician | Por técnico | By technician |
| nav.routes | Rutas | Routes |
| routes.tab.list | Lista | List |
| routes.tab.map | Mapa | Map |
| nav.quotes | Cotizaciones | Quotes |
| section.customers | Clientes | Customers |
| nav.properties | Propiedades | Properties |
| properties.bulkPrices | Precios masivos | Bulk prices |
| properties.import | Importar | Import |
| property.tab.overview | Resumen | Overview |
| property.tab.chemistry | Química | Chemistry |
| property.tab.equipment | Equipo y filtros | Equipment & filters |
| property.tab.prices | Precios | Prices |
| property.tab.deliveries | Reportes enviados | Sent reports |
| property.invitePortal | Invitar al portal | Invite to portal |
| section.teamPayroll | Equipo y nómina | Team & payroll |
| nav.team | Equipo | Team |
| nav.payroll | Nómina | Payroll |
| section.customerBilling | Facturación al cliente | Customer billing |
| nav.invoices | Facturas y AutoPay | Invoices & AutoPay |
| nav.exceptions | Excepciones | Exceptions |
| nav.catalog | Catálogo | Catalog |
| section.reports | Reportes | Reports |
| nav.performance | Rendimiento | Performance |
| nav.sentReports | Reportes enviados | Sent reports |
| section.settings | Configuración | Settings |
| nav.company | Empresa | Company |
| nav.plan | Plan y suscripción | Plan & subscription |
| nav.profile | Mi perfil | My profile |
| header.askAgent | Preguntar a Cadenza | Ask Cadenza |
| dash.pending | Pendientes | Pending |
| dash.liveBoard | Tablero en vivo | Live board |

KAN-212 already renames the *current* flat labels (Hoy, Incidencias, Rendimiento, Reportes enviados, Plan y suscripción, Trabajo puntual). This ticket must reuse those keys where they already exist and only add section / tab / action keys.

---

## Acceptance criteria

### UX

- [ ] **AC-UX-1:** An office user can complete the morning flow (Hoy → incidencias list → a job → a property) using the grouped sidebar. No additional menu item is introduced beyond the approved IA. The ops agent is only in the header / Cmd/Ctrl-K, never in the sidebar.
- [ ] **AC-UX-2:** Loading, empty and error states above are implemented. A section or item that is hidden for the current role or not yet shipped does not appear (no disabled teaser links).
- [ ] **AC-UX-3:** Layout holds at 375 px (drawer + stacked Hoy cards + tab lists that remain usable), 768 px and 1280 px (fixed sidebar, header button visible). The 48 px sidebar/content gap stays fixed by KAN-212 (`w-60` matches `md:pl-60`).
- [ ] **AC-UX-4:** Keyboard: tab order through sidebar, header button, and Cmd/Ctrl-K; Escape closes the mobile drawer and the agent Sheet; focus is visible (AA contrast). Landmarks: navigation, banner, main. Section headings are accessible names, not just color.
- [ ] **AC-UX-5:** Every new chrome string has en and es. Trabajos and Rutas tabs and property-detail tabs persist in the URL (`?tab=`). Filters already in a page stay in the URL.

### Functional

- [x] **AC-1:** Gabriel has approved this SDD before any product-code PR is opened. Approved 29 Nov 2026 via Cadenza.
- [ ] **AC-2:** After KAN-212, the sidebar matches the approved IA for an owner/admin: Hoy (Hoy + Incidencias), Operación (Trabajos, Rutas; Cotizaciones hidden), Clientes (Propiedades), Equipo y nómina (Equipo; Nómina hidden), Facturación al cliente hidden, Reportes (Rendimiento, Reportes enviados), Configuración at the bottom (Empresa, Plan y suscripción, Mi perfil).
- [ ] **AC-3:** Existing routes in the map keep working without a redirect, except `/routes?tab=map` before KAN-210, which redirects to the list tab. New routes are not linked from the menu until their feature ships.
- [ ] **AC-4:** Role visibility matches the table: technicians see only Hoy, Trabajos, Propiedades and Mi perfil; operations do not see Plan y suscripción; technicians never see the agent button.
- [ ] **AC-5:** `/billing` remains Cadenza's own plan. Customer invoicing, when it ships, uses `/invoices` (or a sibling under that prefix), not `/billing`.
- [ ] **AC-6:** The footer dropdown no longer has Settings or Billing entries (those are in Configuración). Language and sign out stay.
- [ ] **AC-7:** Property-list actions (Precios masivos, later Importar) and the property-detail Invite action are not sidebar items. KAN-157 extras are not a sidebar item.
- [ ] **AC-8:** Lint, tsc and unit tests pass, including nav visibility tests per role and "hidden until shipped" items. Playwright against Development, QA tenants only; screenshots at 375 and 1280; MP4 on e2e-media embedded in the PR. Then develop → main, Vercel READY, smoke `/login` 200 and `/api/billing/plans` 200.

## Data model & API

No schema change, no new business API, no migration. UI-only plus any next-intl keys and, if we tighten it, a client-side (and optionally server-side) hide of `billing` for `operations`. Feature visibility for unshipped items is a small config map in the nav (ticket key / flag), not a Vercel env var that Gabriel must set in production.

## Edge cases

- Mid-session role change: nav re-filters without showing a forbidden item for a frame if we can avoid it (Skeleton until role is known).
- Deep link to a hidden tab: fall back to the default tab; do not crash.
- Collapsed sidebar + long Configuración list: Configuración stays pinned at the bottom; the middle sections scroll.
- KAN-212 and this ticket must not land in an order that fights over `Navigation.tsx`. See rollout.
- Public repo: no real customer names, addresses or Caicos data in fixtures, screenshots or this spec.

## AC → test traceability

| AC | Test |
|----|------|
| AC-UX-1, AC-2, AC-6, AC-7 | component tests of `Navigation` / `LayoutWrapper` — approved tree for an owner; agent absent from the sidebar |
| AC-UX-2, AC-4 | same, for technician and operations fixtures |
| AC-UX-5, jobs/routes tabs | unit: `?tab=` round-trip |
| AC-3 | unit or a small integration: `/routes?tab=map` redirect before the map flag is on |
| AC-5 | assert `/billing` still the plan page; invoices link absent until the flag |
| AC-8 | Playwright e2e: office walkthrough of Hoy → Incidencias → Trabajos tabs (Todos, Con problemas, Por técnico) → Propiedades; technician does not see Plan, Reportes, Equipo, Incidencias, or the agent button; 375 and 1280 screenshots |

## Rollout order

1. **KAN-212** (in flight): renames, section-header *support* without new items, gap fix, owner + mobile Plan link, AlertDialog, PageHeader, skills, SDD template. This ticket waits until that PR has merged (or is clearly sequenced) so both do not edit `Navigation.tsx` at once.
2. **KAN-214** component kit: DataTable, EmptyState, Skeleton, Sheet, Tabs, Command. Blocks KAN-213 because Trabajos/Rutas/property tabs and the header command should use the kit, not a one-off.
3. **KAN-215** preview/confirm/result flow: can proceed in parallel with KAN-213; not a hard blocker. First adoption is `/properties/price-bulk`.
4. **KAN-213** (this ticket): this SDD was approved 29 Nov 2026. Product code starts only after KAN-212 and KAN-214 have merged to `develop`. Then develop → main as usual.
5. Feature tickets add or un-hide their items when they ship (KAN-64 already lives on Hoy; KAN-158, 159, 160, 202, 205–211). Each of those SDDs must check "no new menu item" or point at the placeholder already reserved here.
6. **KAN-157** is not blocked by this IA (extras live inside the job). KAN-212 is still supposed to land before KAN-157 merges, per that ticket.

## Approval (29 Nov 2026)

Gabriel approved this SDD via Cadenza on 29 Nov 2026, with these answers (also recorded as ADRs in `decisions.md`):

1. **Hoy:** two sidebar items (Hoy + Incidencias). Pendientes is only a card inside Hoy, not a third sidebar item. (ADR-004)
2. **Trabajos tab:** rename the tab currently called Incidencias to **Con problemas** / **With problems**. `/open-issues` stays Incidencias / Issues. The two surfaces stay distinct. (ADR-005)
3. **Customer invoicing** at `/invoices`; `/billing` stays Cadenza's own plan. (ADR-002)
4. **Configuración:** `/settings` is Mi perfil; `/settings/company` is Empresa; company subpages keep their current URLs. (ADR-003)
5. **Catálogo:** do not create a ticket now. It comes later together with KAN-205. The `/invoices/catalog` path is reserved as a future placeholder and is out of this ticket's scope. (ADR-007)
6. **Plan y suscripción** is hidden from operations; owner and admin only. (ADR-006)
7. **KAN-211** tab label stays "Equipo y filtros" / "Equipment & filters". (see property-detail tabs)
8. **Ops-agent button:** "Preguntar a Cadenza" / "Ask Cadenza" (Cmd/Ctrl-K). KAN-202 uses the same label. (ADR-009)

No further product questions are open on this ticket. Implementation still waits for KAN-212 and KAN-214 to merge.

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-213
- **Notes / deltas from this spec:** …
