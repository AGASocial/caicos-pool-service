# KAN-214 — Decision log

ADR-style entries. Chronological.

---

## ADR-001: Internal kit only; no new menu item

**Status:** Proposed (needs Gabriel's OK)

### Context

The approved KAN-213 information architecture forbids leftover menu items. This ticket is a component kit, not a feature screen.

### Options

1. Add a public "component gallery" route and a menu link so stakeholders can review the kit.
2. Ship primitives only, review them in tests, fixtures, and the product-code PR screenshots.

### Decision

Option 2, pending approval. No kitchen-sink route in production navigation.

### Consequences

- Positive: the approved IA stays intact.
- Negative / follow-ups: reviewers look at Story-like fixtures in Playwright or at first-adoption pages, not at a gallery.

---

## ADR-002: Canonical Sheet, compatible with KAN-202

**Status:** Proposed (needs Gabriel's OK)

### Context

KAN-202 already implemented `@/components/ui/sheet` on its feature branch (shadcn new-york, `side` default `"right"`, `showCloseButton`, `showOverlay`, `modal` passthrough, `sm:max-w-md` / `w-full` via className, Escape to close). KAN-213 and KAN-215 also need that panel, including a compact card at 375 px.

### Options

1. Let KAN-202 keep a private Sheet and invent another overlay here.
2. Promote a single `@/components/ui/sheet` on `develop` that preserves the KAN-202 API, so that branch rebases onto it.

### Decision

Option 2, pending approval.

### Consequences

- Positive: one focus-trap / Escape / close behavior; KAN-202 and KAN-215 do not fork.
- Negative / follow-ups: implementation must compare with the KAN-202 file and not drop `showCloseButton` / `showOverlay`.

---

## ADR-003: Primitives first; at most one list adoption

**Status:** Proposed (needs Gabriel's OK — open question 1)

### Context

KAN-213 already said this ticket should not migrate every list to DataTable. Office staff still need a realistic first use so the kit is not abstract.

### Options

1. Kit + unit tests + Playwright fixture only.
2. Also migrate one existing list (recommendation: Incidencias at `/open-issues`) to EmptyState, DataTable, and Skeleton.
3. Also put a nav Skeleton into `Navigation.tsx` in this ticket.

### Decision

Pending approval. The spec recommends option 2, and leaving the nav Skeleton to the KAN-213 PR if chrome changes should stay there.

### Consequences

- Positive: a visible empty/loading/card pattern on a real page, without touching the approved menu.
- Negative / follow-ups: a small collision risk with later KAN-213 edits to list pages; rebase as usual.

---

## ADR-004: Command is the Cmd/Ctrl-K primitive, not a second sitemap

**Status:** Proposed (needs Gabriel's OK — open question 2)

### Context

cadenza-ux and KAN-213 describe Command as the Cmd/Ctrl-K launcher for **Preguntar a Cadenza** / **Ask Cadenza**. A full jump-to palette of routes would be another navigation surface.

### Options

1. Shortcut helper + agent action only.
2. Also a palette of existing routes (Hoy, Trabajos, Propiedades, …).

### Decision

Option 1, pending approval.

### Consequences

- Positive: no second menu; later tickets can add palette items if Gabriel wants them.
- Negative / follow-ups: power users do not get jump-to until a later ticket.

---

## ADR-005: DataTable is a thin wrapper, cards on mobile, no domain model

**Status:** Proposed (needs Gabriel's OK — open question 3)

### Context

cadenza-ux requires tables to become cards at 375 px. A heavy table library may not be needed for the first lists.

### Options

1. Thin wrapper around shadcn `Table`, with a card layout at 375 px, no extra state library.
2. Introduce `@tanstack/react-table` in this ticket.

### Decision

Option 1, pending approval. Row selection is an optional, default-off slot (question 3) with no apply logic.

### Consequences

- Positive: smaller dependency surface; enough for current lists.
- Negative / follow-ups: a later ticket can adopt a table library if sorting / virtualization require it.

---

## ADR-006: Skeleton does not replace LoadingState

**Status:** Proposed (needs Gabriel's OK)

### Context

`LoadingState` (brand mark + label) is used for full-page and auth waits. KAN-213 wants a slim Skeleton for the nav when the role is unknown, and list placeholders instead of a blank main column.

### Decision

Keep `LoadingState` for full-page / auth. Add `Skeleton` for in-layout placeholders, pending approval.

### Consequences

- Positive: no layout jump from a centered spinner inside a list; auth gate look stays the same.

---

## ADR-007: No product code until this SDD is approved

**Status:** Accepted (process)

### Context

Gabriel asked to approve each new-feature spec (wireframe + menu location, Análisis UX previo) before programming.

### Decision

This folder is committed on a docs branch (`docs/kan-214-component-kit`). No product-code PR, no merge, and no migration until Gabriel approves.

### Consequences

- Positive: KAN-213 and KAN-202 can depend on a reviewed contract.
- Negative / follow-ups: implementation waits on the three open questions in `spec.md`.
