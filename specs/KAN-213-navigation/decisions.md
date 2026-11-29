# KAN-213 — Decision log

ADR-style entries. Chronological.

---

## ADR-001: Implement the menu Gabriel already approved, and hide what is not shipped

**Status:** Accepted (product decision, 29 Nov 2026)

### Context

The sidebar is a flat list of eight items and will grow as invoicing, quotes, payroll, maps and chemistry land. Gabriel approved a grouped IA of six sections plus Configuración, and forbade new menu items while that proposal was in flight. The proposal is now approved.

### Options

1. Ship the full tree including links to pages that do not exist yet.
2. Ship only the groups that already have pages, and add items later without a reserved place.
3. Ship the approved tree, but omit (do not show disabled) every item or section whose feature has not shipped, with a reserved path documented in this SDD.

### Decision

Option 3.

### Consequences

- Positive: the menu stays short today; later tickets un-hide a known slot instead of inventing a new item.
- Negative / follow-ups: each later SDD must point at the reserved slot and keep the "no new menu item" checkbox honest.

---

## ADR-002: Keep existing URLs; put customer invoicing under `/invoices`, not `/billing`

**Status:** Accepted (Gabriel, 29 Nov 2026 — question 3)

### Context

`/billing` and `/billing/plans` are Cadenza's own SaaS subscription. KAN-205 will add invoices and AutoPay for pool customers. Reusing `/billing` would mix two products.

### Options

1. Reuse `/billing` with tabs (Cadenza plan vs customer invoices).
2. New prefix `/invoices` (and `/invoices/exceptions`, `/invoices/catalog`).
3. A Spanish path such as `/facturacion`.

### Decision

Option 2. Existing paths do not move. The only redirect in this ticket is `/routes?tab=map` → `?tab=list` until KAN-210.

### Consequences

- Positive: no bookmark breakage; no clash with plan-billing APIs or smoke tests (`/api/billing/plans`).
- Negative / follow-ups: KAN-205 and KAN-159 must adopt these paths or formally supersede this ADR. `/invoices/catalog` stays a reserved future path (ADR-007); no catalog ticket in this pass.

---

## ADR-003: Split Configuración in the sidebar; keep `/settings` as Mi perfil

**Status:** Accepted (Gabriel, 29 Nov 2026 — question 4)

### Context

Today `/settings` is the profile form, and company pages (templates, customer reports, trash) share that layout's inner nav. Billing is in the user-footer dropdown and, until KAN-212, only for `role === 'admin'` on desktop.

### Options

1. Make `/settings` the company hub and move the profile to `/settings/profile` (requires a redirect).
2. Leave `/settings` as Mi perfil, add `/settings/company` as the Empresa hub, keep company subpage URLs, and move Plan y suscripción to a Configuración item pointing at `/billing`.
3. Leave settings only in the footer dropdown.

### Decision

Option 2. The footer dropdown then only has language and sign out.

### Consequences

- Positive: existing `/settings` bookmarks still open the profile; company and personal settings are finally separated in the sidebar.
- Negative / follow-ups: one new hub route to build; SettingsNav must be split by "personal" vs "company".

---

## ADR-004: Hoy has two sidebar items; Pendientes is a card, not a menu item

**Status:** Accepted (Gabriel, 29 Nov 2026 — question 1)

### Context

The approved menu says Hoy contains the live board (KAN-64), pending items, and incidencias. Incidencias already has `/open-issues`. Pendientes does not have a page.

### Options

1. Three sidebar items under Hoy (Hoy, Pendientes, Incidencias) — Pendientes would need a new page.
2. One sidebar item (Hoy) and both pending and incidencias only as dashboard cards.
3. Two sidebar items (Hoy + Incidencias); Pendientes is only a card on Hoy, with "Ver todo" to `/jobs`.

### Decision

Option 3. The jobs list already exists; a third item would be a new menu entry without a dedicated page.

### Consequences

- Positive: `/open-issues` stays discoverable; no new route for Pendientes.
- Negative / follow-ups: the Trabajos filter for jobs that have an issue is a different list and uses a different label — ADR-005.

---

## ADR-005: The Trabajos tab is "Con problemas", not Incidencias

**Status:** Accepted (Gabriel, 29 Nov 2026 — question 2)

### Context

KAN-212 standardizes the word "Incidencias" / "Issues" in place of "Problemas abiertos" and "Trabajos con incidencias". Those were two slightly different ideas: the follow-up inbox vs jobs that currently have an issue. The draft of this SDD asked whether both surfaces could keep the same glossary word.

### Options

1. Merge them into one page.
2. Keep two surfaces, same glossary word: `/open-issues` under Hoy, and `/jobs?tab=issues` under Operación, both labeled Incidencias / Issues.
3. Keep two surfaces, but give the Trabajos tab a different label.

### Decision

Option 3. `/open-issues` stays Incidencias / Issues. The Trabajos tab is renamed **Con problemas** / **With problems**. The query key stays `?tab=issues`. Merging the two pages would mix a follow-up workflow with a job filter and is out of scope for a navigation ticket.

### Consequences

- Positive: no data-model change; both existing ideas stay reachable; office staff can tell the follow-up inbox from the jobs-with-an-issue filter.
- Negative / follow-ups: i18n and tests that still say "Incidencias" on the Trabajos tab must be updated in this ticket (after KAN-212's glossary rename of the inbox).

---

## ADR-006: operations does not see Plan y suscripción

**Status:** Accepted (Gabriel, 29 Nov 2026 — question 6)

### Context

`entitlements.ts` grants `billing.*` to all office roles, but the UI (and KAN-212) treats Cadenza billing as owner + admin.

### Options

1. Show the link to operations (matches the current entitlement set).
2. Hide the link for operations (and technicians). Optionally tighten the entitlement in this ticket.

### Decision

Option 2. Tightening the server entitlement is recommended in the same PR if it is a small, safe change; otherwise hide the link and file a follow-up.

### Consequences

- Positive: matches who actually pays for Cadenza; consistent with KAN-212.
- Negative / follow-ups: UI and API may stay slightly out of sync if we only hide the link.

---

## ADR-007: Do not create a Catálogo ticket in this pass

**Status:** Accepted (Gabriel, 29 Nov 2026 — question 5)

### Context

The approved Facturación al cliente section lists Catálogo, but there is no Jira key. The brief said to add more tickets only if clearly needed.

### Options

1. Create a Catálogo ticket now.
2. Reserve `/invoices/catalog`, keep the item hidden, and create the ticket later together with KAN-205.
3. Drop the catalog route from this ticket entirely, with no reserved path.

### Decision

Option 2, as a future placeholder with KAN-205. No catalog ticket is created now. `/invoices/catalog` is reserved and documented, but it is out of this ticket's implementation scope. The entire Facturación al cliente section stays hidden until KAN-205. The catalog ticket, when needed, is opened later together with that work.

### Consequences

- Positive: no empty ticket in the backlog; KAN-213 does not build a catalog route.
- Negative / follow-ups: KAN-205 must not silently invent a catalog menu item; open the catalog ticket then, before the item is shown.

---

## ADR-008: Docs PR now; product code only after KAN-212 and KAN-214

**Status:** Accepted (process, updated 29 Nov 2026 after approval)

### Context

Gabriel asked to care for UI/UX and to approve each new-feature spec (wireframe + menu location) before programming. This ticket *is* the navigation. The SDD is now approved.

### Decision

Commit the approved SDD to `specs/KAN-213-navigation/` in a docs-only PR to `develop`. Do not start product code in that PR. Implementation order is KAN-212, then KAN-214, then KAN-213, branching from `develop` after each predecessor has merged. KAN-215 may run in parallel but needs its own approved SDD first.

### Consequences

- Positive: the approved IA is in the repo for later tickets to reference; no half-moved menu in production.
- Negative / follow-ups: KAN-213 product code waits on KAN-212 and KAN-214.

---

## ADR-009: The ops-agent button is "Preguntar a Cadenza" / "Ask Cadenza"

**Status:** Accepted (Gabriel, 29 Nov 2026 — question 8)

### Context

The header control that opens the operations agent (KAN-202) needed a visible label. An earlier draft used "Preguntar a operaciones". The approved navigation wireframe already showed "Ask Cadenza".

### Options

1. "Preguntar a operaciones" / "Ask operations".
2. "Preguntar a Cadenza" / "Ask Cadenza".

### Decision

Option 2. The button label is **Preguntar a Cadenza** / **Ask Cadenza**, with shortcut Cmd/Ctrl-K. KAN-202 uses the same label. It is not a sidebar item.

### Consequences

- Positive: the product name is on the control staff will look for; both tickets stay in sync.
- Negative / follow-ups: any in-flight KAN-202 copy that still says "operaciones" must be updated on that ticket.
