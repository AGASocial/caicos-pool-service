# KAN-64 — Decision log

ADR-style entries. Chronological. Every ADR below was **Accepted** when Gabriel approved `spec.md` on 6 Dec 2026.

---

## ADR-001: The board stays on Hoy; no new menu item or route

**Status:** Accepted

### Context

KAN-213 already places the live board as the first region of Hoy (`/dashboard`) and says not to add a second live-board page. The component is already rendered there for office roles.

### Options

1. Keep the board on Hoy only; no sidebar item; no `/live-status` route.
2. Add a dedicated sidebar item and page.
3. Move the board into the jobs list.

### Decision

Option 1. This ticket fills gaps on the existing Hoy card.

### Consequences

- Positive: matches the approved IA; no extra navigation.
- Negative / follow-ups: Hoy layout order relative to pending and incident cards remains a KAN-213 concern.

---

## ADR-002: No new migration; document the already-applied one

**Status:** Accepted

### Context

`20261029200000_live_status_board.sql` is already applied on the shared database (`ejhrfnauifgvopshnnuv`, remote version `20261029195128`). Production and Development share that database. A docs or product pass must not apply it again.

### Options

1. Leave the schema as is; optionally add a rollback file to the repo without running it.
2. Propose additional columns or constraint changes now.
3. Re-run or rewrite the applied migration.

### Decision

Option 1. No schema change in this ticket.

### Consequences

- Positive: zero risk of shared-DB drift from this SDD.
- Negative / follow-ups: the repo still lacks a rollback file until the product PR adds one for documentation.

---

## ADR-003: GPS map is out of scope

**Status:** Accepted

### Context

Hoy already shows `TechnicianMap` above `LiveStatusBoard`. Locations live in `cadenza_technician_locations`. KAN-162 is the MapLibre → Mapbox swap. The current board description mentions "location," which blurs the two surfaces.

### Options

1. Exclude the map from KAN-64; tighten the board copy.
2. Fold map work into this ticket.
3. Hide the map until KAN-162.

### Decision

Option 1.

### Consequences

- Positive: a clear v1 for the list board; map work stays on its own tickets.
- Negative / follow-ups: KAN-162 and KAN-210 remain open.

---

## ADR-004: Plan gate — Free upsell, paid plans included

**Status:** Accepted

### Context

Jira asked for an optional Standard+ feature flag. The code already defaults the board off for `plan_free` and on for `plan_necessary_month`, `plan_pro_month`, and other non-free plan ids, with an explicit `features.live_status_board` override.

### Options

1. Keep the current gate and upgrade card.
2. Include the board on Free.
3. Require an explicit flag on every plan (no defaults).

### Decision

Option 1.

### Consequences

- Positive: matches the original Standard+ intent without a schema change.
- Negative / follow-ups: upgrade copy already says "Standard or Pro"; keep it aligned with the Necessary / Standard naming in billing.

---

## ADR-005: Plan-features failures are a visible error, not fail-open

**Status:** Accepted

### Context

Today, a failed `GET /api/billing/plan-features` request sets `hasAccess` to true, so a Free company could see the list during a billing outage. A failed jobs query only logs to the console and can look like "no jobs today."

### Options

1. Retryable in-card error; do not grant or hide silently.
2. Keep fail-open so the office never loses the board.
3. Fail closed (always show the upsell on error).

### Decision

Option 1.

### Consequences

- Positive: no accidental data exposure on Free; empty and error states stay distinct.
- Negative / follow-ups: a billing outage temporarily hides the board behind Retry, even for paid companies.

---

## ADR-006: Status badges follow the job status even without timestamps

**Status:** Accepted

### Context

The current helper returns Pending when `in_progress` has no `arrival_time` or `completed` has no `departure_time`. Technicians can also start service without marking en route.

### Options

1. Trust `status` for the badge; omit the relative time when the timestamp is missing. Show cancelled distinctly.
2. Keep the fall-through to Pending.

### Decision

Option 1.

### Consequences

- Positive: the board cannot contradict the job's real status.
- Negative / follow-ups: relative times stay blank until the report is written.

---

## ADR-007: Remaining work is gap-fill, tests, and close-out

**Status:** Accepted

### Context

v1 of the board, the technician action, the plan gate, and the shared-DB migration already shipped, but the ticket has no SDD and is still To Do.

### Options

1. After this spec is approved, only close the listed gaps, add dedicated tests, fill As built, and move Jira to Done.
2. Rebuild the board from scratch.
3. Close Jira now without a gap pass.

### Decision

Option 1.

### Consequences

- Positive: formal AC and UX review without throwing away a working feature.
- Negative / follow-ups: product PR is small and must not expand into KAN-162 / 210 / 213.

---

## ADR-008: No customer or technician notifications in this ticket

**Status:** Accepted

### Context

Standing rule: anything that emails customers ships behind a flag that is off by default. This board is a read-only office view plus an existing job status write.

### Options

1. No email or SMS here; later notification tickets (for example KAN-209) carry their own flags.
2. Add status-change emails now, flagged off by default.

### Decision

Option 1.

### Consequences

- Positive: no surprise customer mail; no new env var.
- Negative / follow-ups: none for this ticket.
