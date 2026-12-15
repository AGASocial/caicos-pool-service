# KAN-289 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-289

---

## ADR-001: Restore DB seed + backfill (not optional field, not inline-create-first)

**Status:** Proposed (recommend accept)

### Context

Trabajo puntual requires a visit type in the UI, but new companies have an empty `cadenza_visit_reasons` catalog because later `handle_new_user` rewrites dropped the original seed while keeping (and later adding) cant-service seeding.

Options compared:

1. **Seed on company create + backfill empty companies** — restores intended product behavior.
2. **Inline “create visit type” on the form** — needs POST API + validation; no settings screen today; does not fix empty catalog for API/other clients.
3. **Make visit type optional / defaulted** — conflicts with current dispatch UX (`visitKindRequired`, required attribute); weakens structured history for ad-hoc jobs.
4. **Combination** — seed/backfill as the fix; empty-state UX; optional inline create later.

### Decision

**(4) with (1) mandatory:** implement seed helper + `handle_new_user` call + backfill. Ship empty-state copy. **Do not** make the dispatch field optional. **Defer** inline create unless Gabriel expands scope.

### Consequences

- Shared DB migration required (Gabriel approval).
- All new companies match pre-regression behavior.
- Existing companies with any custom catalog are not overwritten.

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
