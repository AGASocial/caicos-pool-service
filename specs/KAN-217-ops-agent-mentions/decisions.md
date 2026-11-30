# KAN-217 — Decision log

ADR-style entries. Chronological.

---

## ADR-001: Mentions live in the existing Preguntar a Cadenza Sheet; no menu item

**Status:** Accepted (Gabriel approved this spec, 30 Nov 2026, 4:08 PM CT)

### Context

Gabriel asked for `@` mentions in the operations-assistant chat (KAN-201 / KAN-202). Standing rules forbid new admin-portal menu items without an approved justification. KAN-213 and KAN-214 keep Cmd/Ctrl-K as the launcher for this Sheet, not a second navigation surface.

### Options

1. Add a menu item or a standalone mentions page.
2. Put `@` autocomplete only in the existing right-hand Sheet composer.

### Decision

Option 2. `Navigation.tsx` does not change. Mentions use an inline combobox on the composer, not the KAN-214 Command dialog, so `@` and Cmd/Ctrl-K do not compete.

### Consequences

- Positive: same entry point users already have; no IA debate in this ticket.
- Negative / follow-ups: the composer must juggle mention keyboard handling and Enter-to-send (see ADR-004).

---

## ADR-002: Dedicated mentions endpoint; rely on existing RLS, not a new RPC

**Status:** Accepted

### Context

Staff are rows in `cadenza_profiles` (there is no `technicians` table). SELECT RLS is already `company_id = get_my_company_id()`. `GET /api/team` lists the company but requires `team.view`, has no search or avatars, and is used for assignment UIs.

### Options

1. Reuse `GET /api/team` and filter on the client.
2. Add a `SECURITY DEFINER` RPC / view (for example to join `auth.users.email`).
3. Add `GET /api/ops-agent/mentions?q=` that queries `cadenza_profiles` with the caller's JWT, an explicit `company_id` filter, search, sort, and limit.

### Decision

Option 3. No new RPC or view in v1. Email is not on `cadenza_profiles` and is not shown. Duplicate names are disambiguated with role, avatar or initials, and the inactive label.

### Consequences

- Positive: same security model as the rest of the agent (JWT + RLS, no service role); smaller surface than opening email; tests can target one route.
- Negative / follow-ups: if Gabriel later wants an email suffix, that needs a denormalized column or a carefully scoped RPC, and a new approval.

---

## ADR-003: Structured mentions array plus an in-text token; server re-validates

**Status:** Accepted

### Context

KAN-216 tools must not guess between two people named Juan. A display name in the prompt is not enough. The safe Markdown renderer will also drop a `user:` href, so the token cannot be “just a link.”

### Options

1. Only a structured `mentions` array on the JSON body (the model might not see it unless we inject context).
2. Only a token in the message text (the client can omit or forge ids; history is good, validation can be missed).
3. Both: `@[Display Name](user:<uuid>)` in the text **and** a `mentions` array, with the server re-loading every id against `cadenza_profiles` + `company_id` and injecting a verified block into the model context. Render chips in the UI; never treat `user:` as a navigable href.

### Decision

Option 3. Persist the validated array on the proposed `mentions jsonb` column. Client-supplied display names are ignored in favor of `full_name` from the database. A bare typed `@Nombre` is not resolved to an id.

### Consequences

- Positive: the model and future KAN-216 tools get an unambiguous `user_id`; logs stay auditable; forged cross-company ids fail closed.
- Negative / follow-ups: the token parser must stay in sync between composer, transcript, and Markdown. KAN-216 still has to prefer these ids when it is implemented.

---

## ADR-004: Enter / Tab select a mention; a mention does not notify

**Status:** Accepted

### Context

The composer today sends on Enter (Shift+Enter inserts a newline). A mention list that does not intercept Enter will send a half-written message. Gabriel also asked whether a bare mention should notify the mentioned person.

### Options

1. Enter always sends; the user must click the list (rejected: bad keyboard UX, easy mis-send).
2. While the list is open, Enter and Tab insert the highlight; Escape closes the list only (first press); mentioning someone sends no notification in this phase.

### Decision

Option 2. Notifications (email, push, SMS, in-app) are out of scope. If they are wanted later, that is a new ticket, and anything that emails ships behind a flag that is off by default.

### Consequences

- Positive: keyboard path is complete; no surprise emails to staff or customers.
- Negative / follow-ups: document that Escape may need two presses to close the Sheet when the list is open.

---

## ADR-005: No new feature flag; inactive people stay visible

**Status:** Accepted

### Context

Phase A already has `OPS_AGENT_ENABLED`. Mentions do not write operational data. Inactive technicians are still part of history and of “who is Juan?”

### Options

1. A new `OPS_AGENT_MENTIONS_ENABLED` flag, off by default.
2. Ship mentions as part of the existing enabled Sheet; show inactive people last and labeled, and let KAN-216 refuse them as assignees.

### Decision

Option 2 (Gabriel approved questions 2 and 5). Treat `scheduled_deactivation_at` in the future as still active.

### Consequences

- Positive: no Production env-var change for this ticket; historical questions still work.
- Negative / follow-ups: operators can mention someone who can no longer take a route; the Phase B preview must say so.
