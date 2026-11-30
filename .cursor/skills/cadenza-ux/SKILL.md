---
name: cadenza-ux
description: Cadenza admin-portal UX rules — approved navigation, en/es glossary, components, states, responsive breakpoints, accessibility, URL filters, preview/confirm/undo, and the UI PR checklist. Use when changing admin-portal UI, navigation, copy, or SDD specs; before opening or reviewing a UI PR; and when adding or renaming a menu item.
---

# Cadenza admin portal UX

Follow this skill for every admin-portal (and shared UI) change. The product is used in English and Spanish by pool service office staff (owner, admin, operations) and, in a more limited way, technicians.

## Mandatory rules

1. **No new menu item** unless the ticket's SDD justifies it in Análisis UX previo and `decisions.md`. Default is no new item.
2. **Run `web-design-guidelines`** (`.cursor/skills/web-design-guidelines/`) against every changed UI file before opening a UI PR. Fix findings or record why a finding is accepted.
3. Fill **Análisis UX previo** in `specs/_template/spec.md` (user and moment of day, job story, flow, navigation with the "no agrega ítem al menú" checkbox, text wireframe, states, bulk/destructive actions, en/es copy, whether the ops agent can do it, AC-UX-1…AC-UX-5). Gabriel reviews the wireframe and menu placement before coding a new feature.
4. **Do not put Caicos customer data** in the public repo. Never print secrets. Do not email customers without Gabriel's approval.

## Approved navigation

Six sections plus Configuración at the foot of the sidebar / user area. Implement new screens inside these destinations; do not invent a seventh section without an SDD justification.

### Hoy

- Live status board (KAN-64), pending work, and issues.
- Route stays `/dashboard`. Label: Today / Hoy.

### Operación

- **Trabajos** (`/jobs`) — future tabs: Todos, Incidencias, Por técnico. Until those tabs exist, Incidencias also lives at `/open-issues`.
- **Rutas** (`/routes`) — future tabs: Lista y Mapa (KAN-210).
- **Cotizaciones** (KAN-206) — not shipped yet; do not add a menu item until that ticket lands and the SDD says so.
- Priced extras from KAN-157 live **inside the job**, not as a menu item.

### Clientes

- **Propiedades** (`/properties`) — entry points for Precios masivos (`/properties/price-bulk`) and Importar (KAN-160) are actions on this page, not new sidebar items.
- Property detail tabs (future): Química (KAN-208), Equipo y filtros (KAN-211), Precios, Reportes enviados.
- **Invitar al portal** (KAN-207) is an action in the property detail, not a menu item.

### Equipo y nómina

- **Equipo** (`/team`)
- **Nómina** (KAN-158) — no menu item until that ticket ships and the SDD says so.

### Facturación al cliente

- Customer invoices and AutoPay (KAN-205), Excepciones (KAN-159), Catálogo.
- **Hidden until KAN-205 ships.** Do not add this section or its items beforehand. This is not the Cadenza SaaS subscription page.

### Reportes

- **Rendimiento** (`/reports`) — Performance / Rendimiento.
- **Reportes enviados** (`/reports/deliveries`) — Sent reports / Reportes enviados.

### Configuración

Stays out of the main section list as a footer / user-menu group, separating company settings from personal ones:

- Company: SMS (KAN-209), customer portal, other company settings.
- **Plan y suscripción** (`/billing`) — Cadenza SaaS plan. Visible to **owner and admin**, including on mobile. Not visible to operations or technicians.
- **Mi perfil** (`/settings`) — personal profile and language.

### Ops agent (KAN-202)

The operations agent is **not a menu item**. It opens from a **global header button** and **Cmd/Ctrl-K** into a **side panel**. Only owner, admin, and operations. Disabled by default (`OPS_AGENT_ENABLED`).

## Glossary (en / es)

Use these labels at every user-visible call site. Do not mix old and new names.

| Concept | en | es | Route (if any) |
|---------|----|----|----------------|
| Home / today | Today | Hoy | `/dashboard` |
| Open issues (nav, titles, dashboard card) | Issues | Incidencias | `/open-issues` |
| Cadenza SaaS subscription | Plan & subscription | Plan y suscripción | `/billing` |
| Job performance reports | Performance | Rendimiento | `/reports` |
| Customer report send log | Sent reports | Reportes enviados | `/reports/deliveries` |
| One-off visit dispatch | One-time job | Trabajo puntual | existing ad-hoc job create route |
| Jobs | Jobs | Trabajos | `/jobs` |
| Routes | Routes | Rutas | `/routes` |
| Properties | Properties | Propiedades | `/properties` |
| Team | Team | Equipo | `/team` |
| Settings / profile | Profile, Settings | Mi perfil, Configuración | `/settings` |
| Section: Operations | Operations | Operación | — |
| Section: Clients | Clients | Clientes | — |
| Section: Team & payroll | Team & payroll | Equipo y nómina | — |
| Section: Customer billing | Customer billing | Facturación al cliente | hidden until KAN-205 |
| Section: Reports | Reports | Reportes | — |

Do **not** use the old strings in UI: Dashboard (as the home label), Open issues / Problemas abiertos, Jobs with issues / Trabajos con incidencias (as a title — use Issues / Incidencias), Billing / Facturación for the SaaS plan link, Reports / Reportes for the performance page label, Report delivery / Envío de reportes, Ad-hoc dispatch / Despacho ad-hoc.

Leave unrelated copy alone: invoice/historial de facturación for payment receipts, "problems found" on a single visit, technician-app strings, unless a ticket explicitly changes them.

## Components

Prefer the existing shared components. New list/filter UI should move toward this kit (shadcn), even if a given ticket only uses a subset:

| Component | Use |
|-----------|-----|
| `PageHeader` | Title, description, and actions on **every** dashboard page. Do not invent a one-off `h1` style. |
| `AlertDialog` | All destructive confirms. Never `confirm()` or `window.confirm()` in the admin portal. |
| `DataTable` | Tables with bulk actions; **card layout on mobile**. |
| `EmptyState` | Empty lists and zero results. |
| `Skeleton` | Loading placeholders that match the layout. |
| `Sheet` | Side panels, including the ops agent. |
| `Tabs` | In-page sections (Trabajos, Rutas, property detail). Do not use tabs as a reason to add sidebar items. |
| `Command` | Cmd/Ctrl-K command palette / agent launcher. |

## States

Every screen specifies and implements:

- **Loading** — skeleton or inline spinner; no layout jump if avoidable.
- **Empty** — a clear next action, not a blank table.
- **Error** — inline message, recoverable; no raw stack traces.
- **Read-only** — when entitlements or the free-plan lock apply, controls are disabled or hidden with an explanation, not a silent failure.

## Responsive

Design and verify at **375**, **768**, and **1280** px. The sidebar is `w-60` (collapsed `w-20`); main content offset must match (`md:pl-60` / `md:pl-20`). Do not add a second page-level padding on top of `LayoutWrapper`. On 375, navigation is the drawer; primary actions stay reachable; tables become cards.

## Accessibility

WCAG **AA**. Full keyboard use: visible `:focus-visible` rings, no keyboard traps, labeled icon-only buttons, clickable labels, `aria-live` for async toasts/status. Semantic headings via `PageHeader` (`h1` once per page). Decorative icons `aria-hidden`. See also `web-design-guidelines`.

## Filters in the URL

Search, tabs, pagination, date ranges, and other view state belong in the query string so links are shareable and back/forward works. Do not keep the only copy of a filter in component state.

## Preview, confirm, result, undo

For anything that **touches money or many rows** (and for other destructive bulk actions), use the KAN-156 price-bulk flow:

1. **Preview** the exact effect (counts, amounts, sample rows).
2. **Confirm** in an `AlertDialog` or dedicated confirm step — not a native `confirm()`.
3. **Result** with a clear success or error summary.
4. **Undo** when it is safe to reverse (or a clear statement when it is not).

Single-row destructive actions (delete route, cancel subscription, delete payment method, delete template) at least need an `AlertDialog` confirm whose cancel path mutates nothing.

## PR checklist (UI)

- [ ] SDD includes Análisis UX previo; "no agrega ítem al menú" is checked or justified.
- [ ] No new sidebar item (or the justification is in the SDD and this PR description).
- [ ] en and es copy matches the glossary, or the glossary is updated in the same PR.
- [ ] `PageHeader` on new/changed pages; no native `confirm()`.
- [ ] Loading, empty, error, and read-only states handled.
- [ ] Checked at 375, 768, and 1280 px.
- [ ] Keyboard and AA: labels, focus, no traps.
- [ ] Filters/tabs persist in the URL where they apply.
- [ ] Money or bulk changes use preview → confirm → result, with undo when applicable.
- [ ] `web-design-guidelines` was run on the changed UI and findings were fixed or accepted.
- [ ] No customer data and no secrets in the diff, tests, or fixtures committed to this public repo.

## References

- Spec template: `specs/_template/spec.md`
- Price-bulk reference: `specs/KAN-156-pricing-model/` and `admin-portal/src/app/[locale]/(dashboard)/properties/price-bulk/`
- Vendor review skill: `.cursor/skills/web-design-guidelines/`
