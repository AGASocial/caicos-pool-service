# KAN-290 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-290

---

## ADR-001: Fix display + i18n first; do not migrate expires_at by default

**Status:** Accepted (Gabriel Dec 15 2026)

### Context

Reported wrong calendar date and raw `technician` on the ES invite success card. API uses `setDate(+expires_in_days)` (correct day math). Success card uses raw role and locale-less `toLocaleDateString()`.

### Options

1. Assume storage is wrong → bulk UPDATE expiries.
2. Fix UI (locale date + role i18n) + add API offset tests; audit storage read-only; repair only if proven.
3. Change expiry to date-only midnight UTC to “simplify” display.

### Decision

**(2).** Ship UI/i18n + tests. No happy-path migration. Any UPDATE needs Gabriel approval after verification.

### Consequences

- Fast, low-risk fix for confirmed role bug and locale ambiguity.
- Avoids shortening/lengthening valid unused invites by mistake.

---

## ADR-002: Use app locale with month: 'short'

**Status:** Accepted (Gabriel Dec 15 2026)

### Context

Numeric `2/3/2027` is ambiguous across en-US vs es-ES and matched the bug report wording.

### Decision

Format with `useLocale()` / next-intl locale and `{ year: 'numeric', month: 'short', day: 'numeric' }`.

### Consequences

- Clearer for bilingual operators.
- Slightly longer string on the meta line — acceptable.

---

## ADR-003: Share role label mapping with Team pending list

**Status:** Accepted (Gabriel Dec 15 2026)

### Context

Pending list already translates; invite success does not.

### Decision

One shared normalize → translation key map; both call sites use it.

### Consequences

- No drift between list and success card.
