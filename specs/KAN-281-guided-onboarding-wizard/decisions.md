# KAN-281 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-281

---

## ADR-001: Derive setup progress — no `onboarding_progress` table/column

**Status:** Accepted (Gabriel 14 Dec 2026)

### Context

Ticket asks whether to store wizard progress or derive it from company phone/city/timezone, techs, customers, routes.

### Options

1. New `onboarding_progress` JSONB/column/table + skip flags.
2. Derive from existing rows only.
3. Hybrid (derive + dismissed_at).

### Decision

**(2)** Derive from existing data. Skip does not need storage: incomplete derived steps keep the Hoy card.

### Consequences

- Positive: no migration; progress stays true if user uses sidebar forms.
- Negative: cannot record "user skipped forever" separately from "not done" — acceptable per product (card until done).
- Follow-up: grandfather rule so old companies are not nagged (ADR-003).

---

## ADR-002: Company step fields without city/timezone columns

**Status:** Accepted (Gabriel 14 Dec 2026)

### Context

`cadenza_companies` has `name`, `phone`, `email`, `address` — **no `city` or `timezone`** (`docs/schema.sql`). Ticket lists city + timezone on step 1.

### Options

1. Migration adding `city` + `timezone` (**REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**).
2. v1 company step = confirm name + phone (+ optional address); city on property; timezone = app default until later.
3. Stuff city/timezone into `address` text — brittle.

### Decision

**(2)** No migration for v1. Document city/timezone as deferred. If Gabriel requires them on the company row, use SQL in `plan.md` only after explicit BD approval.

### Consequences

- Positive: specs/implementation unblocked without shared DB change.
- Negative: company-level timezone for banners/jobs remains global default.

---

## ADR-003: Existing companies — no forced wizard; narrow Hoy card

**Status:** Accepted (Gabriel 14 Dec 2026)

### Context

Existing tenants already have data; they must not be dropped into a 4-step wizard on login.

### Options

1. Show card whenever any step incomplete (would nag phone-less operating companies).
2. Auto-entry only from `onboarding/success` / Free subscribe; Hoy card only if zero properties **and** zero technicians.
3. Feature-flag by `company.created_at` after ship date.

### Decision

**(2)** Redirect wizard only from post-plan success paths. Hoy card only for empty ops graph.

### Consequences

- Positive: QA tenant with routes/customers unaffected.
- Negative: empty-ish old sandbox with no tech/property might see the card — acceptable.

---

## ADR-004: Reuse `/wizard` URL; do not add menu item

**Status:** Accepted (Gabriel 14 Dec 2026)

### Context

Stub wizard already at `/wizard`. Project forbids unexplained new admin menu items.

### Decision

Repurpose `/wizard` for the guided steps. Entry: success CTA + Hoy card only. **No** Navigation item.

### Consequences

- Deep links work; discoverability via card after skip.
