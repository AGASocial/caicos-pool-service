# KAN-288 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-288

ADR-style entries. **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Close-day is a local confirmation; job statuses remain source of truth

**Status:** Proposed

### Context

Older narratives (`FEATURE-TECHNICIAN-APP.md`, IMPLEMENTATION-ROADMAP End-of-Day) describe a wrap-up moment. KAN-68 found only “Daily Progress N of N.” Options: UI-only confirmation, or a new DB table for closures.

### Options

1. UI summary + confirm with **AsyncStorage** (or equivalent) flag per tech + local date; no migration.
2. New `cadenza_technician_day_closures` table + RLS (**REQUIERE APROBACIÓN DE GABRIEL**).
3. Do nothing — keep Maestro progress proxy only.

### Decision

**(1)** Ship the close-day sheet and local acknowledgment. Office already sees completed/skipped via Live Status Board and Jobs. Reject (3) as the product outcome. Defer (2) unless Gabriel requires an audit timestamp independent of job rows.

### Consequences

- Positive: No shared-DB risk; matches “prefer no migration”; admin needs no new menu.
- Negative: Admin cannot query “who tapped Close day” until a later ticket.
- Follow-up: Optional table SQL already drafted in `plan.md`.

---

## ADR-002: Enable Close day with `isJobClosedForDay`; align progress with closed count

**Status:** Proposed

### Context

Progress card counts only `completed`. Skipped visits are closed for the tech but do not advance “N of N completed.”

### Decision

Enable Close day when every job is `completed` or `skipped`. **Recommend** updating the progress numerator (and/or copy) to closed-for-day so Maestro and humans see a coherent “day done” signal. Exact string change (`jobs completed` vs `jobs closed`) is an implementation detail — keep en/es clear.

### Consequences

- Positive: Can't-service / skipped days can still close.
- Negative: Copy change may need Maestro regex tweak (`04-close-day.yaml`).

---

## ADR-003: No new admin-portal menu item

**Status:** Proposed

### Decision

Document that office visibility = existing Live Status Board + Jobs/Reports. Do not add `Navigation.tsx` entries.

### Consequences

- Positive: Complies with project nav rule.
- Negative: No dedicated “day closures” admin list (acceptable for v1).
