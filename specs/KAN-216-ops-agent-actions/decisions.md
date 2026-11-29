# KAN-216 — Decision log

ADR-style entries. Chronological.

---

## ADR-001: The model can propose, only a user click can apply

**Status:** Proposed (pending Gabriel's approval of this spec)

### Context

Gabriel wants operators to resolve work from the assistant, including executing changes. Phase A is read-only. A tool-calling model that can both preview and apply would be able to write without a human confirm if the tool is registered.

### Options

1. Register apply tools and instruct the model to ask for confirmation in text (rejected: the model can still call the tool).
2. Register apply tools that require a `confirmed: true` argument from the model (rejected: the model can set the flag itself).
3. Propose tools only. Apply happens on `POST /api/ops-agent/actions/confirm` after an explicit Confirm click, with a stored proposal and preview token.

### Decision

Option 3. There is no model-callable execute/apply tool in Phase B.

### Consequences

- Positive: confirm is enforceable in tests and at the API, even with a stale or adversarial client.
- Negative / follow-ups: the UI must render a Confirm control from the proposal payload; a text “yes” in the composer does not apply.

---

## ADR-002: Reuse the KAN-215 flow inside the existing Sheet; no menu item

**Status:** Proposed

### Context

KAN-215 extracts the KAN-156 price-bulk preview → confirm → result pattern as a shared primitive. KAN-213 already places the assistant on the header button **Preguntar a Cadenza ⌘K**. Adding a menu item is not allowed.

### Options

1. Build a one-off confirm card just for the agent.
2. Consume KAN-215, and require that its hook/primitive works headless inside a Sheet.

### Decision

Option 2. This ticket is blocked by KAN-215. The contract the agent needs (proposal object, compact card, confirm, stale 409, result link, optional undo, idempotency key) is listed in the spec so the KAN-215 SDD can include it.

### Consequences

- Positive: one confirm pattern in the product; price-bulk and the agent stay consistent.
- Negative / follow-ups: KAN-215's current ticket text is page-oriented; its SDD must add the headless/Sheet case. This ticket waits rather than forking a widget.

---

## ADR-003: First actions wrap existing APIs only

**Status:** Proposed

### Context

The brief asks for a first set of write actions chosen from real existing capabilities, such as reassigning visits, rescheduling a job, assigning a route, resolving an incidencia, and bulk prices.

### Options

1. Broad “the agent can do anything an admin can do.”
2. A small first set that maps 1:1 onto existing writes, excluding anything that emails customers (completing a job, sending reports).

### Decision

Option 2. The five actions in the spec. Completing or cancelling a job is out of scope because `PATCH /api/jobs/[id]` to `completed` can trigger customer report processing.

### Consequences

- Positive: no new operational writes; permissions already exist; easier to test.
- Negative / follow-ups: there is no bulk reassign endpoint today, so this ticket adds a preview/apply helper that updates the same `technician_id` column (user JWT, RLS, preview token). `assign_route` changes the standing route technician only; moving already generated jobs is a separate `reassign_visits` proposal (open question whether we auto-offer it).

---

## ADR-004: Actions flag off by default; Phase A cap still applies

**Status:** Proposed

### Context

Phase A already has `OPS_AGENT_ENABLED` (off by default) and a $5 monthly cap. Writes need their own off switch so Phase A can be enabled first. Production env vars are pasted by Gabriel.

### Decision

Add `OPS_AGENT_ACTIONS_ENABLED`, off by default, plus an optional `OPS_AGENT_ACTIONS_ALLOWLIST`. Confirm does not call the model and is not charged against the cap, but new proposals cannot be created once the cap is reached. This ticket does not set production env vars.

### Consequences

- Positive: Phase A can ship without write risk; Gabriel turns actions on later.
- Negative / follow-ups: two flags to reason about in the UI (actions-disabled copy vs fully hidden assistant). Open question: per-action switches from day one, or the allow-list later.

---

## ADR-005: Proposed proposals table; do not apply until the spec is approved

**Status:** Proposed

### Context

Phase A `cadenza_ops_agent_tool_calls` is append-only with status `ok` / `error`. A confirm-later flow needs a proposal identity, preview token, idempotency key, lifecycle status, and optional undo metadata. A new standing rule forbids applying migrations on the shared database before Gabriel approves the spec.

### Options

1. Overload `tool_calls` with updates (conflicts with append-only).
2. New `cadenza_ops_agent_proposals` table, with tool_calls still used as an append-only audit log.

### Decision

Option 2, as a proposal only in this SDD. Implementation will add the migration and rollback file after approval, take a backup, and apply then — not now.

### Consequences

- Positive: respects the new migration rule; audit trail stays append-only.
- Negative / follow-ups: confirm depends on the new table (503 `SCHEMA_PENDING` if missing).

---

## ADR-006: Undo only when a safe revert exists

**Status:** Proposed

### Context

KAN-215 and the UX template ask for undo on money or many-row changes. Price-bulk history already has `batch_id`, but there is no revert API. A fake undo would be worse than none.

### Decision

Ship undo for `reassign_visits`, `reschedule_job`, and `assign_route` by restoring the previous values through the same user-scoped write path. Omit undo for `bulk_price_change` until a revert API exists. Omit undo for `resolve_incidencia` unless reopen is confirmed (open question).

### Consequences

- Positive: no fake controls; price-bulk stays honest.
- Negative / follow-ups: KAN-215 must still define the undo slot; a later ticket can add price-bulk revert and turn the control on.
