# KAN-289 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-289

---

## ADR-001: Code-only ensure + empty UX (DB trigger deferred)

**Status:** Accepted (Gabriel Dec 15 2026 impl approval — no shared-DB migration)

### Context

Trabajo puntual requires a visit type in the UI, but new companies have an empty `cadenza_visit_reasons` catalog because later `handle_new_user` rewrites dropped the original seed while keeping (and later adding) cant-service seeding.

Implementation approval explicitly prefers **code-only** (app-side defaults via existing insert path) and does **not** cover migrations/backfills on the shared DB.

Options compared:

1. **Seed on company create + backfill empty companies** — restores intended product behavior (needs migration).
2. **App ensure on GET visit-reasons** — owner/admin inserts seven defaults when active catalog is empty (RLS).
3. **Make visit type optional / defaulted** — conflicts with current dispatch UX.
4. **Combination** — (2) now; (1) SQL left in `plan.md` for later Gabriel approval.

### Decision

**(4) with (2) shipped:** `ensureDefaultVisitReasons` on list endpoints + empty-state copy. **Do not** make the dispatch field optional. Migration/backfill **not applied**.

### Consequences

- Owner/admin opening Jobs → Trabajo puntual (or any visit-reasons GET) seeds the catalog without a migration.
- Operations role cannot insert under current RLS — empty copy remains until an admin loads the API or Gabriel applies trigger SQL.
- Signup trigger permanence still needs a future migration (SQL in `plan.md`).

---

## ADR-002: English catalog labels in seed

**Status:** Proposed (recommend accept)

### Context

Original migration used English labels. App UI is bilingual via next-intl; catalog labels are free-text company data.

### Decision

Keep English labels and English slugs identical to `20260328140000_…` VALUES.

### Consequences

- Consistent with companies already seeded.
- ES UI still shows English option text until a future edit UI exists — acceptable for MVP.

---

## ADR-003: Backfill only companies with zero rows

**Status:** Proposed (recommend accept)

### Context

Some companies may have deleted defaults or keep a partial custom set.

### Decision

Backfill only when `NOT EXISTS (SELECT 1 FROM cadenza_visit_reasons WHERE company_id = c.id)`. Do not upsert missing slugs into non-empty catalogs in this ticket.

### Consequences

- No surprise duplicates or label overwrites.
- Rare “all inactive” catalogs remain a follow-up.

---

## ADR-004: No new admin menu for visit types

**Status:** Proposed (recommend accept)

### Context

Project rule: no new admin-portal menu items unless explicitly required.

### Decision

Stay on `/jobs/new` empty state only. No Settings nav entry in KAN-289.

### Consequences

- Ops recovery = migration/backfill; not self-serve catalog in this ticket.
