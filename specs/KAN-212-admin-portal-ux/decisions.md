# KAN-212 — Decision log

ADR-style entries. Chronological.

---

## ADR-001: Keep existing routes

**Status:** Accepted

### Context

Labels such as Dashboard and Reportes are changing, and it is tempting to rename `/dashboard` to `/today` or `/open-issues` to `/issues`.

### Options

1. Rename routes to match the new labels.
2. Keep routes and only change labels.

### Decision

Keep existing routes (option 2) unless a change is trivially safe. None of these renames is worth breaking bookmarks, emails, or in-flight PRs (KAN-157).

### Consequences

- Positive: no redirects, no broken links, easier rebase for other worktrees.
- Negative / follow-ups: URL path still says `dashboard` and `open-issues` while the UI says Hoy and Incidencias. A later navigation ticket may add redirects if Gabriel wants pretty paths.

---

## ADR-002: Section headers group existing items; full menu is documented only

**Status:** Accepted

### Context

Gabriel approved a 6-section menu plus Configuración, and also said not to add new menu items while that navigation proposal is prepared. This ticket is the short "quick fixes + tooling" slice that must land before KAN-157.

### Options

1. Implement the full new menu (tabs, hidden Facturación al cliente, etc.) now.
2. Only add section headers around existing items and describe the target menu in `cadenza-ux`.

### Decision

Option 2. Group current items as: Hoy (`/dashboard`); Operación (`/jobs`, `/open-issues`, `/routes`); Clientes (`/properties`); Equipo y nómina (`/team`); Reportes (`/reports`, `/reports/deliveries`). Configuración remains the user-menu footer (profile, plan, language). Do not add Facturación al cliente or an agent nav item.

### Consequences

- Positive: no new items; KAN-157 can rebase on stable hrefs; the skill is the contract for later tickets.
- Negative / follow-ups: Trabajos/Rutas tabs, property detail tabs, and the component kit stay for a follow-up ticket.

---

## ADR-003: Plan y suscripción uses owner + admin, not a new entitlement

**Status:** Accepted

### Context

The link is currently gated with `role==='admin'`, so owners do not see it, and it is missing from the mobile user menu.

### Options

1. Introduce a new entitlement check.
2. Show the link when role is `owner` or `admin`.

### Decision

Option 2. Owners already have the same office entitlements as admins. Operations and technicians still must not see it.

### Consequences

- Positive: matches the approval; small, obvious diff.
- Negative / follow-ups: if a later role model splits billing from owner, switch this to `hasEntitlement`.

---

## ADR-004: Vendor skill is copied, not a submodule

**Status:** Accepted

### Context

The Vercel `web-design-guidelines` skill must live in `.cursor/skills/web-design-guidelines/` with license and attribution, and must be run before every UI PR.

### Options

1. Git submodule pointing at vercel-labs/agent-skills.
2. Copy the skill files (SKILL.md, references, license) and keep attribution in the skill itself.

### Decision

Option 2, pinned to the upstream files at the time of this ticket, with license and source URL retained so the copy stays attributable.

### Consequences

- Positive: no submodule friction for other worktrees.
- Negative / follow-ups: the skill documents how to refresh the snapshot (already described upstream).
