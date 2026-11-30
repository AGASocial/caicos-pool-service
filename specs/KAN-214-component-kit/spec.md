# KAN-214 — Admin portal component kit (DataTable, EmptyState, Skeleton, Sheet, Tabs, Command)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-214 |
| **Status** | Draft — awaiting Gabriel's approval before coding |
| **PR** | _(docs branch only until this spec is approved; no product-code PR yet)_ |
| **Siblings** | [KAN-212](https://agasocial.atlassian.net/browse/KAN-212) (done; UX skills and AlertDialog / PageHeader); [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) navigation (approved; blocked by this kit); [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) ops agent (uses Sheet); [KAN-215](https://agasocial.atlassian.net/browse/KAN-215) preview/confirm/result (uses Sheet, not this ticket) |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |

> Privacy: no customer data in this file. Details in Jira.
> [x] **No agrega ítem al menú.** This ticket ships shared primitives. It does not add a sidebar, header, or user-menu item, and it does not change the approved KAN-213 information architecture.

## Análisis UX previo

This ticket does not add a screen. It standardizes six building blocks so later tickets (KAN-213 tabs and header command, KAN-202 / KAN-216 agent Sheet, list pages) share one look, one keyboard behavior, and one set of empty / loading states. Gabriel still reviews this placement and the wireframes before coding, because the primitives will appear on almost every office page.

### Usuario y momento del día

- **Who:** office staff (`owner`, `admin`, `operations`) in the admin portal, and, more rarely, a `technician` who opens the portal (Hoy, Trabajos, Propiedades, Mi perfil only).
- **Moment:** all day. Typical uses: scanning a list (Trabajos, Propiedades, Incidencias), switching tabs once KAN-213 lands, waiting for a list to load, or opening the ops-agent Sheet with **Preguntar a Cadenza** / Cmd/Ctrl-K (KAN-202).
- **Who it is not for:** customers. The customer portal is out of scope.

### Job story

- Cuando abro una lista o un panel en el portal, quiero ver la misma tabla o tarjetas, el mismo vacío, la misma carga y el mismo panel lateral en todas las pantallas, para no aprender un patrón distinto en cada página y para que el teclado y la pantalla de 375 px funcionen igual.

### Flujo

1. A page or panel renders one of the kit pieces. Nothing in this ticket changes sign-in, routing, or the sidebar items approved in KAN-213.
2. While data is loading, the caller shows a **Skeleton** that matches the layout (list, table, or a slim nav list). Full-page and auth waits keep using the existing `LoadingState` (brand mark + "Loading" / "Cargando").
3. If the list has no rows, the caller shows **EmptyState** (title, short explanation, optional next-action button). Not a blank table.
4. If the list has rows, **DataTable** shows a table from 768 px up, and a **card stack at 375 px**. Filters and tabs stay in the URL (caller's job, as in cadenza-ux).
5. In-page sections (Trabajos, Rutas, property detail) will use **Tabs** once KAN-213 wires them. This ticket only ships the Tabs primitive; it does not add those tabs to the pages.
6. The ops agent (KAN-202) and later confirm cards (KAN-215) open in a right-hand **Sheet**. Escape and the close control dismiss it. This ticket ships the canonical Sheet and must stay compatible with the Sheet KAN-202 already uses.
7. Cmd/Ctrl-K is provided by **Command** as a shortcut primitive. The visible action remains **Preguntar a Cadenza** / **Ask Cadenza**, wired by KAN-202 / KAN-213. This ticket does not add a new header button of its own.

### Dónde vive en la navegación

- **Nowhere new.** No sidebar item, no header item, no user-menu item, no kitchen-sink or preview route in production navigation.
- Primitives are imported by existing pages and by later tickets. They appear *inside* destinations already approved in KAN-213 (Hoy, Trabajos, Incidencias, Propiedades, etc.).
- The agent Sheet continues to open from the header button / Cmd/Ctrl-K, not from the menu (KAN-202, KAN-213).
- `Navigation.tsx` is not modified in this ticket, except optionally to consume a nav **Skeleton** when the role is not yet known (recommended; see open question 1). That is not a new item.

- [x] **No agrega ítem al menú.**

### Wireframe (texto)

DataTable at 1280 px:

```
+-- PageHeader (existing) ------------------------+
|  Incidencias                      [ actions ]   |
+-------------------------------------------------+
|  [filters already on the page, URL-backed]      |
|  +--------------------------------------------+ |
|  | Property     Technician    Status          | |
|  | Property A   Tech A        Open            | |
|  | Property B   Tech B        Open            | |
|  +--------------------------------------------+ |
+-------------------------------------------------+
```

DataTable at 375 px (cards, not a clipped table):

```
+-- Incidencias ---------+
|  [Card] Property A     |
|  Tech A · Open         |
|  [Card] Property B     |
|  Tech B · Open         |
+------------------------+
```

EmptyState:

```
+--------------------------------------+
|  (optional icon)                     |
|  No open issues                      |
|  When a visit needs follow-up, it    |
|  will show up here.                  |
|  [ View jobs ]                       |
+--------------------------------------+
```

Skeleton (list / table placeholder):

```
+--------------------------------------+
|  ████████████          ██████        |
|  ████████████          ██████        |
|  ████████████          ██████        |
+--------------------------------------+
```

Sheet (right-hand, agent-compatible, also 375 px full width):

```
+-- current page ----------------+  +-- Sheet ------------------+
|  Hoy / Trabajos / …            |  | Title                  [X]|
|                                |  |---------------------------|
|                                |  | Body (chat, preview, or   |
|                                |  | any caller content)       |
|                                |  |---------------------------|
|                                |  | Footer (optional)         |
+--------------------------------+  +---------------------------+
```

Tabs (primitive only; KAN-213 places them on Trabajos / Rutas / property detail):

```
[ Todos ]  [ Con problemas ]  [ Por técnico ]
---------------------------------------------
(tab panel)
```

Command / Cmd/Ctrl-K (primitive; the visible label is the approved agent button, not a new menu item):

```
Header:  [ 🔍  Preguntar a Cadenza    ⌘K ]
```

### Estados

| State | What the user sees |
|-------|--------------------|
| **Loading** | Skeleton that roughly matches the target layout. `LoadingState` remains for full-page / auth. No blank main column. `role="status"` / `aria-busy` as appropriate. |
| **Empty** | EmptyState with title, description, and optional action. Never an empty `<table>` with no explanation. |
| **Error** | Not a new primitive. Callers keep an inline, recoverable error (existing pattern). The kit must not swallow or replace that. |
| **Read-only / forbidden** | DataTable can hide or disable row actions the caller marks as unavailable. No silent failure. This ticket does not change entitlements. |
| **Sheet open** | Focus moves into the panel (or to a caller-chosen element). Escape and the close control dismiss it and return focus to the trigger, unless the caller overrides (KAN-202 already does this). |
| **Sheet closed** | Trigger is focusable again. Opening the Sheet is not a navigation change. |
| **Tabs** | The selected tab is clear (visible selected state, `aria-selected`). Disabled / hidden tabs are omitted, not shown as dead teasers (KAN-213 rule). |
| **Command** | Shortcut is announced. It must not confirm a pending form or a KAN-215 proposal. |

### Acciones masivas o destructivas

This ticket does not introduce a new bulk or money write. DataTable may later expose a **row-selection slot** for callers, but Confirm, preview, and undo stay with `AlertDialog` (KAN-212) or the shared KAN-215 flow. The kit must not call `confirm()` or apply writes on selection alone.

### Copy en / es

Shared, generic strings only. List-specific titles stay with the caller and must follow the cadenza-ux glossary (Hoy, Incidencias, Trabajos, Con problemas / With problems on the Trabajos tab, Plan y suscripción, etc.). Implementation uses `messages/en.json` and `messages/es.json` with keys such as `kit_*`.

| Key | English | Español |
|-----|---------|---------|
| `kit_emptyTitle` | Nothing here yet | Todavía no hay nada |
| `kit_emptyDescription` | When there is something to show, it will appear here. | Cuando haya algo que mostrar, aparecerá aquí. |
| `kit_loading` | Loading… | Cargando… |
| `kit_close` | Close | Cerrar |
| `kit_selectedCount` | {count, plural, one {# selected} other {# selected}} | {count, plural, one {# seleccionado} other {# seleccionados}} |
| `kit_noResults` | No results | Sin resultados |
| `kit_commandHint` | Cmd+K | Cmd+K (Ctrl+K on non-macOS, announced for screen readers) |

Callers should prefer passing their own title, description, and action labels into EmptyState and Sheet. The keys above are fallbacks.

### ¿Lo puede hacer el agente de operaciones?

Not as a new capability in this ticket. The agent (KAN-202 / KAN-216) **uses** this kit: the right-hand Sheet, and Cmd/Ctrl-K via Command. This ticket must not break that. The agent still does not get a menu item.

### Criterios UX

- [ ] **AC-UX-1:** No new menu item. Primitives appear only inside existing or already reserved destinations (KAN-213). `Navigation.tsx` gains no new link.
- [ ] **AC-UX-2:** Empty, loading, and (where the primitive owns them) open/close and selected-tab states are implemented as specified. Error and read-only remain the caller's responsibility, with slots that do not fight those states.
- [ ] **AC-UX-3:** DataTable is a usable card stack at 375 px and a table at 768 / 1280 px. Sheet works at 375 px (full width, same as KAN-202) and as a right panel at 768 / 1280 px. Tabs remain usable when they wrap. Skeletons do not overflow the main column.
- [ ] **AC-UX-4:** WCAG AA and full keyboard use: visible focus, labelled close and icon-only controls, no keyboard trap in Sheet or Command, Escape closes the Sheet (and does not confirm anything), Tab cycles inside the Sheet while it is open. `web-design-guidelines` is run on the new UI files before the product-code PR.
- [ ] **AC-UX-5:** en/es fallbacks are defined. The kit does not invent destructive writes; bulk/money confirms stay on AlertDialog / KAN-215.

---

## Problem

The admin portal already has `PageHeader`, `AlertDialog`, `LoadingState`, and a set of form controls, but lists, empty states, in-layout loading, in-page tabs, side panels, and Cmd/Ctrl-K are one-off. KAN-213 needs shared Tabs, a nav Skeleton, and a Command primitive. KAN-202 already opens a right-hand Sheet and must not be forced onto a second, incompatible panel. Without a kit, each later ticket will invent its own table, empty message, and overlay.

## Scope

### In scope

- Add these shared primitives under `admin-portal/src/components/ui/`, following the project's shadcn config (new-york, slate, lucide), plus thin Cadenza wrappers where the raw shadcn piece is not enough:
  - **DataTable** — table from 768 px; card layout at 375 px; optional empty and loading slots; optional row-selection slot if approved (open question 3).
  - **EmptyState** — title, description, optional action, optional icon.
  - **Skeleton** — shadcn `Skeleton` plus a couple of layout helpers (list rows, slim nav list) for KAN-213.
  - **Sheet** — canonical shadcn Sheet, **compatible with the one KAN-202 already uses** (see Requirements).
  - **Tabs** — shadcn Tabs. URL `?tab=` stays the caller's job (KAN-213).
  - **Command** — shadcn/cmdk Command (and CommandDialog if needed) plus a Cmd/Ctrl-K shortcut helper. The only intended first action is the ops-agent launcher (KAN-202 / KAN-213). A full jump-to-route palette is an open question.
- Unit tests for keyboard, empty/loading slots, DataTable's 375-px card layout (jsdom / class or role assertions), and Sheet close/Escape.
- en/es fallback keys listed above.
- A Playwright fixture that mounts the compact DataTable cards, EmptyState, and a right-hand Sheet at 375 and 1280 px against Development, QA tenants only, **without adding a production menu item**. Screenshots and an MP4 on e2e-media belong in the later product-code PR, not this docs branch.

### Non-goals

- Adding any item to the sidebar, header, or user menu, or any public kitchen-sink route.
- Implementing the KAN-213 navigation regroup, Trabajos / Rutas / property tabs, or the **Preguntar a Cadenza** button (those tickets consume this kit).
- Implementing KAN-215 preview/confirm/result, or any ops-agent chat logic (KAN-202 / KAN-216).
- Replacing the mobile nav drawer in `LayoutWrapper` with Sheet, unless a tiny shared hook is clearly safe. Default: leave the existing drawer alone.
- Replacing `LoadingState` or `PageHeader` or `AlertDialog`.
- Migrating every existing list to DataTable in this ticket (KAN-213 explicitly left that out). One optional first adoption is an open question.
- Changing Vercel production env vars, sending email, touching the technician app, or any database migration.
- Updating the cadenza-ux skill's stale "Incidencias" tab label — that is "Con problemas" / "With problems" per approved KAN-213; the skill can be corrected in the KAN-213 product-code PR.

## Requirements

1. Implementation starts only after Gabriel approves this SDD.
2. No new menu item. `Navigation.tsx` gets no new link.
3. **Sheet compatibility with KAN-202.** The canonical module is `@/components/ui/sheet` and must export at least `Sheet`, `SheetTrigger`, `SheetClose`, `SheetContent`, `SheetHeader`, `SheetFooter`, `SheetTitle`, `SheetDescription`. `SheetContent` must accept `side` (default `"right"`), `showCloseButton`, `showOverlay`, and a `className` / style override so a caller can use `w-full` at 375 px and `sm:max-w-md` (as KAN-202 does). Root must pass through `modal` (KAN-202 uses `modal={false}`). Escape and the close control dismiss the sheet; focus behavior is overridable via the usual Radix content handlers.
4. **Tabs** are the only in-page tab primitive later tickets should use. Do not add a second tab component.
5. **Skeleton** is for in-layout placeholders. **LoadingState** stays for full-page and auth.
6. **DataTable** must not depend on a particular domain model. Callers pass columns and rows. At 375 px, rows render as cards (cadenza-ux). At 768 / 1280 px, render a semantic table (`table` / headers).
7. **Command** must not confirm forms or KAN-215 proposals. Cmd/Ctrl-K is the shortcut; the user-visible label of the header button stays **Preguntar a Cadenza** / **Ask Cadenza** (KAN-213). This ticket does not render that button unless it is only a reusable trigger used by KAN-202 / KAN-213.
8. No migration. No production env changes. No customer or Caicos data in fixtures or screenshots.
9. Run `.cursor/skills/web-design-guidelines` on the new UI files before the product-code PR, and follow `.cursor/skills/cadenza-ux`.

## Acceptance criteria

- [ ] **AC-1:** Gabriel has approved this SDD before any product-code PR is opened.
- [ ] **AC-2:** The six primitives exist under `admin-portal/src/components/ui/` (Sheet, Tabs, Command, Skeleton, EmptyState, DataTable) and are documented by this folder.
- [ ] **AC-3:** Sheet keeps the KAN-202-compatible API in Requirements item 3. A unit test covers open, Escape close, and close-button close.
- [ ] **AC-4:** DataTable renders a table at a 1280-px layout and cards at a 375-px layout. Empty and loading slots work.
- [ ] **AC-5:** EmptyState renders title, description, and an optional action; the action is a real button or link with an accessible name.
- [ ] **AC-6:** Skeleton exposes a generic block plus a list/nav helper. It does not replace `LoadingState`.
- [ ] **AC-7:** Tabs can select a panel by keyboard (arrow keys or Tab, following the shadcn/Radix tabs pattern) and show the selected state accessibly.
- [ ] **AC-8:** Command (or its helper) registers Cmd/Ctrl-K without adding a menu item and without confirming unrelated dialogs.
- [ ] **AC-9:** No new item in `Navigation.tsx`. Lint, tsc, and unit tests pass. Product-code PR (after approval) includes Playwright against Development, QA tenants only, screenshots at 375 and 1280, and an MP4 on e2e-media.
- [ ] **AC-UX-1 … AC-UX-5:** see Análisis UX previo.

## Data model & API

No database tables, no new business API, no RLS changes, no migration.

Component paths (illustrative):

- `admin-portal/src/components/ui/sheet.tsx`
- `admin-portal/src/components/ui/tabs.tsx`
- `admin-portal/src/components/ui/command.tsx`
- `admin-portal/src/components/ui/skeleton.tsx`
- `admin-portal/src/components/ui/empty-state.tsx`
- `admin-portal/src/components/ui/data-table.tsx` (wrapper; may use `table.tsx` primitives)

New npm packages, if needed, stay in `admin-portal` only (for example `cmdk` and the matching Radix tabs package). Do not add a table-state library unless it clearly earns its weight; a thin wrapper around shadcn `Table` is enough for this ticket.

## Edge cases

- Reduced motion: Sheet / Command animations respect `prefers-reduced-motion` (KAN-202's Sheet already does).
- Overflow: long cell text and card titles use ellipsis or wrapping without breaking the 375-px column (web-design-guidelines content-handling).
- Many rows: DataTable does not invent pagination, but it must scroll inside the page; do not mount a horizontal-only table at 375 px.
- Nested overlays: opening a Sheet on top of a dialog is a caller problem; the kit should not break existing AlertDialogs.
- Technician role: primitives do not themselves hide Incidencias or Plan; callers and later nav work do.
- Public repo: no real customer names, addresses, or Caicos data in fixtures, screenshots, or this spec. Wireframe labels such as "Property A" are fictional.

## AC → test traceability

| AC | Test file / name |
|----|------------------|
| AC-3 | `admin-portal/src/components/ui/__tests__/sheet.test.tsx` — open, Escape, close button |
| AC-4 | `data-table.test.tsx` — table vs card layout slot; empty and loading |
| AC-5 | `empty-state.test.tsx` — title, description, named action |
| AC-6 | `skeleton.test.tsx` — renders status-friendly placeholder |
| AC-7 | `tabs.test.tsx` — keyboard selection / aria-selected |
| AC-8 | `command.test.tsx` — Cmd/Ctrl-K helper; no menu item |
| AC-9, AC-UX-1 | grep or a small test that `Navigation.tsx` does not gain a kit/demo link |
| AC-UX-3, AC-UX-4 | Playwright fixture at 375 and 1280 (product-code PR) |
| AC-UX-5 | en/es keys present |

## Open questions for Gabriel

Please confirm or correct these before coding:

1. **First adoption in this ticket:** ship the kit with unit tests and a Playwright fixture only, or also migrate one existing list (recommendation: **Incidencias** at `/open-issues`) to EmptyState + DataTable + Skeleton? Migrating every list stays out of scope (KAN-213 already said so). A nav Skeleton in `Navigation.tsx` can wait for the KAN-213 PR if you prefer zero chrome changes here.
2. **Command:** only the Cmd/Ctrl-K primitive for **Preguntar a Cadenza** / **Ask Cadenza**, or also a jump-to palette of existing routes (Hoy, Trabajos, Propiedades, …)? Recommendation: **shortcut + agent action only** in this ticket, so we do not add a second navigation surface.
3. **DataTable selection:** display-only in this ticket, or include an optional row-selection slot (checkboxes) for later bulk work, without any apply/confirm logic here? Recommendation: **include the optional slot**, default off.

## As built

<!-- Fill on close, after Gabriel approves and the product-code PR ships. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-214
- **Notes / deltas from this spec:** …
