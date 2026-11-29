# KAN-216 — Ops-agent Phase B: actions with preview and confirmation

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-216 |
| **Epic** | [KAN-201](https://agasocial.atlassian.net/browse/KAN-201) (Relates to [KAN-28](https://agasocial.atlassian.net/browse/KAN-28)) |
| **Blocked by** | [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) (Phase A) and [KAN-215](https://agasocial.atlassian.net/browse/KAN-215) (shared preview / confirm / result) |
| **Status** | Draft — waiting for Gabriel's approval. **No application code and no migration applied until then.** |
| **PR** | _(docs-only branch; no PR to main)_ |

> Privacy: no customer data in this file. Details in Jira.
>
> Phase A design (approved): header button **Ask Cadenza** / **Preguntar a Cadenza ⌘K** opens a right-hand Sheet; roles `owner`, `admin`, and `operations` only; `OPS_AGENT_ENABLED` off by default; $5 monthly cap per company; AI Gateway with OIDC; read-only tools using the user's JWT and RLS; tables `cadenza_ops_agent_conversations`, `cadenza_ops_agent_messages`, and `cadenza_ops_agent_tool_calls`. Spec: [`specs/KAN-202-ops-agent/spec.md`](https://github.com/AGASocial/caicos-pool-service/blob/feat/kan-202-ops-agent/specs/KAN-202-ops-agent/spec.md) on `feat/kan-202-ops-agent`.

## Problem

Office staff can already ask the operations assistant about today's work (Phase A), but they still have to leave the Sheet and use separate screens to reassign visits, move a job, assign a route, close an incidencia, or apply a bulk price change. Gabriel wants the operator to resolve the day from the assistant, by asking and by executing. Phase A stays read-only and ships first. This ticket is the actions phase that follows it: the assistant proposes a change, shows a preview, and applies it only after an explicit confirm, using the shared KAN-215 flow.

## Scope

### In scope

- Keep the Phase A entry point and Sheet. No new menu item and no change to `Navigation.tsx` for this ticket.
- A first set of write actions, each wrapping a capability that already exists in the admin portal (see [First action set](#first-action-set)).
- Propose-only model tools. Execution happens only after an explicit user click on Confirm, via a confirm API — never because the model called an execute tool.
- Integration with the KAN-215 shared preview → confirm → result flow (including undo when the underlying API can reverse the batch safely).
- Kill switch `OPS_AGENT_ACTIONS_ENABLED`, off by default. Phase A `OPS_AGENT_ENABLED` and the $5 monthly cap still apply.
- Idempotency key on confirm. Audit rows in `cadenza_ops_agent_tool_calls`. Per-action role checks that match the existing APIs. A bulk-row limit.
- A proposed additive migration for proposals (and rollback SQL) committed with the implementation later — **written as a proposal in this spec only; not applied now**.
- Unit tests and local E2E against Development with QA tenants only.

### Non-goals

- Adding any item to the admin-portal sidebar or any menu.
- Completing or cancelling jobs (completing a job can trigger a customer report email).
- Creating or deleting jobs or routes.
- Sending email, SMS, or any other notification to customers. Anything that would notify a customer stays behind a flag that is off, and is out of this ticket unless Gabriel approves it.
- Payroll and exceptions (Phase C, after KAN-158 and KAN-159).
- Invoicing, AutoPay, catalog, quotes (later tickets).
- Proactive alerts (Phase D).
- Changing Vercel production environment variables.
- Implementing KAN-215 itself. This ticket consumes its contract; if KAN-215 is not yet approved or shipped, this ticket stays blocked.
- Applying any database migration before Gabriel approves this spec.

## Análisis UX previo

This section is the source of truth for the Phase B interface. Gabriel reviews the wireframe and this placement before implementation starts.

### Usuario y momento del día

- **Who:** An office user with the role `owner`, `admin`, or `operations`, already signed in, with Phase A enabled for their environment.
- **Moment:** Mid-shift, usually morning dispatch or early afternoon recovery. They are already in the assistant Sheet (or they open it with **Preguntar a Cadenza ⌘K**) because a technician called in, a route is overloaded, an incidencia can be closed, or prices need a bulk adjustment. They want to finish the change without hunting through Trabajos, Rutas, Incidencias, or Precios masivos.
- **Who it is not for:** Technicians and any other non-office role. They never see the assistant, and the confirm API returns 403.
- **When it is absent:** If `OPS_AGENT_ENABLED` is off, Phase A is hidden and Phase B cannot appear. If Phase A is on but `OPS_AGENT_ACTIONS_ENABLED` is off (the production default), the assistant still answers questions but does not offer Confirm on any write; it explains that actions are turned off.

### Job story

Cuando estoy en el portal de oficina y ya sé lo que hay que cambiar (pasar las visitas de un técnico a otro, mover un trabajo, asignar una ruta, cerrar una incidencia o aplicar un cambio de precio masivo), quiero pedírselo al asistente y ver una vista previa con Confirmar y Cancelar en el mismo panel, para ejecutar el cambio sin salir de la pantalla en la que estoy y sin que el asistente escriba nada hasta que yo pulse Confirmar.

### Flujo

1. The office user opens the existing Sheet with **Preguntar a Cadenza** or Cmd/Ctrl-K (Phase A). The current route and the sidebar do not change.
2. They ask for a change in natural language (for example, “move Technician A's visits today to Technician B”).
3. The assistant may use Phase A read-only tools to identify the technicians, jobs, route, incidencia, or price filter, then calls a **propose** tool only. That tool writes no operational data. It stores a proposal and returns a preview (who/what changes, before → after, count, preview token).
4. The Sheet shows an **action card** in the transcript: title, short summary, a diff of the affected rows, and two buttons: Confirm and Cancel. Nothing has been written yet.
5. **Cancel** dismisses the proposal (status `cancelled`). No writes. The composer stays enabled.
6. **Confirm** is an explicit click (or keyboard activation of that button). It calls the confirm API with the proposal id and an idempotency key. The model is not invoked to perform the write.
7. **Executing:** Confirm and Cancel are disabled. The card shows a progress state.
8. **Success:** the card shows how many rows changed, a reference / batch id when the API returns one, a result link to the relevant screen (jobs, route, incidencias, or price-bulk history), and an Undo control when the action supports a safe revert. If undo is not available, the control is omitted (never a fake undo).
9. **Failure:** the card shows a clear error (including stale preview 409: the set changed, preview again). No partial success is reported as success. Composer stays enabled.
10. Closing the Sheet does not confirm a pending proposal. Reopening in the same session can still show a non-expired pending proposal in the transcript, still waiting for Confirm.

### Dónde vive en la navegación

- Same placement as KAN-202 and the approved KAN-213 navigation: the global header button **Preguntar a Cadenza ⌘K** and the right-hand Sheet. Not a sidebar item, not a user-menu item, and not a new primary route.
- Result links may deep-link to existing screens (`/jobs`, a job detail, `/routes/…`, `/open-issues`, `/properties/price-bulk`) without adding menu entries.
- `Navigation.tsx` is not modified in this ticket.

- [x] **No agrega ítem al menú.**

### Wireframe (texto)

Sheet with a proposed action card (preview, no writes yet):

```
+-- current page (unchanged) -------------+  +-- Sheet: Operations assistant --+
|  Hoy / Trabajos / Rutas / Incidencias   |  | Operations assistant         [X]|
|                                         |  |---------------------------------|
|                                         |  | You: Move Technician A's        |
|                                         |  | visits today to Technician B.   |
|                                         |  |                                 |
|                                         |  | Assistant: I can reassign       |
|                                         |  | 8 visits. Nothing has been      |
|                                         |  | changed yet.                    |
|                                         |  | +-----------------------------+ |
|                                         |  | | Reassign visits             | |
|                                         |  | | Technician A → Technician B | |
|                                         |  | | Today · 8 visits            | |
|                                         |  | |-----------------------------| |
|                                         |  | | Property     Before  After  | |
|                                         |  | | 12 Oak St    Tech A  Tech B | |
|                                         |  | | 44 Pine Ave  Tech A  Tech B | |
|                                         |  | | … 6 more                    | |
|                                         |  | |-----------------------------| |
|                                         |  | | [ Cancel ]   [ Confirm ]    | |
|                                         |  | +-----------------------------+ |
|                                         |  |---------------------------------|
|                                         |  | [ Type a question…     ]  [Send]|
+-----------------------------------------+  +---------------------------------+
```

Confirm and cancel on the card (focus on Confirm, Cancel always available until the click):

```
| | Reassign visits · 8 visits today              |
| | [ Cancel ]                     [ Confirm ]    |
```

Executing:

```
| | Reassigning 8 visits…                         |
| | [ Cancel disabled ]         [ Confirm disabled] |
```

Success with a result link (and Undo when supported):

```
| | 8 visits reassigned to Technician B.          |
| | Reference 7c2a…                               |
| | [ View today's jobs ]            [ Undo ]     |
```

Failure (including stale preview):

```
| | This change could not be applied. The         |
| | matching visits changed since the preview.    |
| | Nothing was changed. Preview again.           |
| | [ Ask again ]                                 |
```

Actions disabled (flag off) — still the same Sheet, no Confirm:

```
| Assistant: I can see Technician A's 8 visits    |
| today, but actions are turned off in this       |
| workspace. Nothing was changed.                 |
| (no Confirm button)                             |
```

### Estados

| State | What the user sees |
|-------|--------------------|
| **Empty / Phase A empty** | Unchanged from KAN-202 until the user asks for a change. |
| **Loading (propose)** | Pending assistant row; Send disabled until the turn finishes. No Confirm yet. |
| **Proposed** | Action card with diff, count, Cancel and Confirm. Operational data unchanged. |
| **Executing** | Card shows progress; Confirm and Cancel disabled; composer may stay visible but should not allow a second confirm of the same proposal. |
| **Success** | Count, reference / batch id, result link, Undo only when supported. |
| **Failure** | Inline error on the card; no implication that data changed unless a documented partial-failure list is shown (default is all-or-nothing). Composer enabled. |
| **Stale preview (409)** | Failure copy that the set changed; ask the user to preview again; no writes. |
| **Cancelled** | Card marked cancelled; no writes. |
| **Cap reached** | Phase A cap state. The model is not called, so no new proposal is created. A proposal already sitting on screen may still be confirmed (confirm does not call the model) unless it has expired or the actions flag is off. |
| **Actions disabled** | Assistant can still answer read-only questions. Propose tools and the confirm API are refused. No Confirm button. |
| **Forbidden / signed out** | 403 / 401 as in Phase A. Confirm also returns 401 / 403 and writes nothing. |

### Acciones masivas o destructivas

Every Phase B action uses preview → confirm → result, including single-row changes, so the model can never write on its own.

- **Bulk or money (reassign visits, bulk prices, and any action over one row):** the card lists the affected rows (or a compact summary plus “N more”), the before/after values, and the count. Confirm is required. Undo is offered when the API can reverse the batch safely. Price-bulk history already has `batch_id`, but **there is no revert API today** — ship without a fake undo (omit the control) until a revert exists; flag this as a KAN-215 / follow-up requirement.
- **Destructive-adjacent (resolve / close an incidencia):** treated as confirm-required. Undo is offered only if the review API can safely reopen the same record; otherwise omit undo and say so in the result.
- **Bulk limits:** job/visit/route actions default to a reviewable cap of **100 rows** per proposal (open question if Gabriel wants a different number). Price-bulk keeps its existing cap of **5,000** properties (`MAX_BULK_PROPERTIES`). If the match set is larger, the propose tool refuses with a clear message and writes nothing; the user must narrow the request. The Sheet should not try to render thousands of rows: show the first page in the card and, for price-bulk, a link to `/properties/price-bulk`.

### Copy en / es

User-visible strings. Implementation uses `messages/en.json` and `messages/es.json` with keys such as `opsAgentAction_*`. No customer or person names in the copy. Technician and property names in a live card come from the user's own company data at runtime, not from this file.

| Key | English | Español |
|-----|---------|---------|
| `opsAgentAction_confirm` | Confirm | Confirmar |
| `opsAgentAction_cancel` | Cancel | Cancelar |
| `opsAgentAction_executing` | Applying this change… | Aplicando este cambio… |
| `opsAgentAction_success` | The change was applied. | El cambio se aplicó. |
| `opsAgentAction_failure` | This change could not be applied. Nothing was changed. | No se pudo aplicar este cambio. No se cambió nada. |
| `opsAgentAction_stale` | The matching records changed since the preview. Nothing was changed. Preview again. | Los registros coincidentes cambiaron desde la vista previa. No se cambió nada. Vuelve a generar la vista previa. |
| `opsAgentAction_cancelled` | Cancelled. Nothing was changed. | Cancelado. No se cambió nada. |
| `opsAgentAction_undo` | Undo | Deshacer |
| `opsAgentAction_undoUnavailable` | This change cannot be undone from the assistant. | Este cambio no se puede deshacer desde el asistente. |
| `opsAgentAction_viewResult` | View result | Ver resultado |
| `opsAgentAction_disabled` | Actions are turned off in this workspace. The assistant can still answer questions. Nothing was changed. | Las acciones están desactivadas en este espacio de trabajo. El asistente todavía puede responder preguntas. No se cambió nada. |
| `opsAgentAction_forbidden` | You do not have permission to apply this change. | No tienes permiso para aplicar este cambio. |
| `opsAgentAction_capWithPending` | The assistant has reached this company's monthly cost limit, so it cannot propose new changes. A change already previewed can still be confirmed or cancelled. | El asistente alcanzó el límite de costo mensual de esta empresa, así que no puede proponer cambios nuevos. Un cambio que ya está en vista previa todavía se puede confirmar o cancelar. |
| `opsAgentAction_tooMany` | Too many records match this request. Narrow it and try again. Nothing was changed. | Demasiados registros coinciden con esta solicitud. Afínala e inténtalo de nuevo. No se cambió nada. |
| `opsAgentAction_reassignTitle` | Reassign visits | Reasignar visitas |
| `opsAgentAction_rescheduleTitle` | Reschedule job | Reprogramar trabajo |
| `opsAgentAction_assignRouteTitle` | Assign route | Asignar ruta |
| `opsAgentAction_resolveIssueTitle` | Resolve issue | Resolver incidencia |
| `opsAgentAction_bulkPriceTitle` | Bulk price change | Cambio de precio masivo |
| `opsAgentAction_nothingWritten` | Nothing has been changed yet. | Todavía no se ha cambiado nada. |

The Phase A empty-state line that says the assistant cannot change jobs or assignments must be updated in this ticket (en and es) once actions are enabled, so it does not contradict Confirm. When actions are flagged off, keep the Phase A wording.

### ¿Lo puede hacer el agente de operaciones?

Yes — this ticket is the first actions phase of that agent. It can do the five actions below, only after Confirm, and only when `OPS_AGENT_ACTIONS_ENABLED` is on. It cannot complete or cancel jobs, send customer messages, or perform Phase C/D work.

### Criterios UX

- [ ] **AC-UX-1:** Navigation placement matches this section. No new menu item. The entry remains the header button and Cmd/Ctrl-K Sheet from KAN-202 / KAN-213.
- [ ] **AC-UX-2:** Empty, loading, proposed, executing, success, failure, stale, cancelled, cap-reached, and actions-disabled states are specified above and implemented.
- [ ] **AC-UX-3:** The Sheet and action card work at 375, 768, and 1280 px. At 375 the card stacks the diff and the buttons; the current page remains in the background or the Sheet uses the full width as in Phase A.
- [ ] **AC-UX-4:** WCAG AA and full keyboard use: focus visible, labelled Confirm and Cancel, no keyboard trap in the Sheet, Escape closes the Sheet without confirming, Enter in the composer sends a message and does not confirm a pending proposal.
- [ ] **AC-UX-5:** en/es copy is defined in the table above. Every write uses preview → confirm → result, with undo only when the API can reverse the change safely.

## First action set

Chosen from capabilities that already exist. The assistant does not invent new operational writes; it wraps these APIs / helpers with the user's JWT and RLS.

| Action id | User intent (example) | Existing capability | Propose / apply | Default roles | Bulk cap | Undo in this ticket |
|-----------|----------------------|---------------------|-----------------|---------------|----------|---------------------|
| `reassign_visits` | “Move Technician A's visits today to Technician B.” | `PATCH /api/jobs/[id]` already updates `technician_id`. There is no bulk endpoint today. | New preview + apply helpers that update the same column through the user-scoped client, with a preview token and all-or-nothing apply. | `owner`, `admin`, `operations` | 100 jobs | Yes, if we store the previous `technician_id` per row and write a revert that uses the same path. Proposed: include revert for this action. |
| `reschedule_job` | “Move this job to tomorrow morning.” | `PATCH /api/jobs/[id]` already updates `scheduled_date` and `scheduled_time`. | Preview + apply for one or more jobs (same cap). Do not change `status`. | `owner`, `admin`, `operations` | 100 jobs | Yes, revert previous date/time the same way. |
| `assign_route` | “Assign this route to Technician B.” | `PATCH /api/routes/[id]` already updates `technician_id`. | Preview + apply for one route (the standing assignment). Does **not** by itself move already generated jobs; the assistant may offer a follow-up `reassign_visits` proposal for today's jobs on that route. | `owner`, `admin`, `operations` | 1 route | Yes, revert previous route technician. |
| `resolve_incidencia` | “Close the open issue on this property.” | `POST /api/open-issues/review` (`resolved`, `source`, `id`, `review_job_id`, optional `note`). Office roles can already review. | Preview the issue (property, source, current state) + confirm calls the same review helper. | `owner`, `admin`, `operations` (not the technician-only path; the assistant is office-only) | 1 issue per proposal (a later turn can do another) | Only if the review API can safely reopen; otherwise omit undo. **Open:** confirm whether reopen exists or is a follow-up. |
| `bulk_price_change` | “Raise the monthly rate by $10 for every property currently at $150.” | `POST /api/properties/price-bulk/preview` and `/apply` (KAN-156). Office roles. Stale token → 409. Cap 5,000. Returns `batch_id`. | Wrap those two endpoints. Do not fork the pricing math. | Same as KAN-156: office roles (`owner`, `admin`, `operations`) | 5,000 (existing) | **No live undo.** History has `batch_id` but no revert API. Omit the Undo control and link to price-bulk. Flag as a KAN-215 / follow-up requirement. |

Jobs in `completed` or `cancelled` status are excluded from `reassign_visits` and `reschedule_job` unless Gabriel says otherwise (open question). This ticket does not call `processCustomerReportForJob` and does not set job `status` to `completed` or `cancelled`.

## Action rules

1. **Confirm is mandatory.** A propose tool never writes operational data. There is no model-callable `execute_*` / `apply_*` tool. The confirm route refuses a request that does not refer to a stored proposal created by the same user and company, with a valid preview token, in status `proposed`, and not expired.
2. **User JWT and RLS.** All reads and writes use `createAuthenticatedRouteClient()` (or the same user-scoped helpers as the existing APIs). No service role.
3. **Role permissions per action** follow the table above and the existing API. A role that cannot perform the underlying action gets 403 and no writes (for example a technician hitting the confirm URL).
4. **Idempotency.** Each confirm request carries an `idempotency_key` (UUID). The same user/company/key returns the original result and does not apply the write twice.
5. **Audit.** Every propose, confirm, cancel, failure, and undo inserts a row in `cadenza_ops_agent_tool_calls` (tool name, arguments, high-level result, status). Proposal state also lives in the proposed `cadenza_ops_agent_proposals` table.
6. **Bulk limits** as in the table. Over the cap: refuse, no writes.
7. **Flags, all off by default in production (this ticket does not set production env vars):**
   - `OPS_AGENT_ENABLED` — Phase A master switch; must be on for the Sheet to exist.
   - `OPS_AGENT_ACTIONS_ENABLED` — Phase B master switch, off by default. When off, propose tools and the confirm API return a disabled code and write nothing operational.
   - Optional allow-list `OPS_AGENT_ACTIONS_ALLOWLIST` (comma-separated action ids). If unset and the master actions flag is on, all five actions above are available. If set, only listed actions are available.
8. **Cost cap.** The Phase A monthly cap still applies to model calls. Confirm, cancel, and undo do not call the model and are not blocked by the cap, except that a new proposal cannot be created once the cap is reached.
9. **No customer notifications.** These five actions must not send email, SMS, or other customer notifications. If a future action would notify a customer, it stays behind a dedicated flag that is off and needs Gabriel's approval.
10. **Stale preview.** If the underlying set or any before-value changed since propose, confirm returns 409, writes nothing, and the card tells the user to preview again (same idea as price-bulk).
11. **Isolation.** Company A cannot propose, confirm, or see company B's proposals, jobs, routes, issues, or prices.

## Requirements on KAN-215

KAN-215 is not approved yet. Phase B needs the shared flow to be usable **inside the ops-agent Sheet**, not only on a full page like `/properties/price-bulk`. The SDD for KAN-215 should include the following contract. Anything it does not yet cover is listed as a gap that KAN-215 must support (or explicitly defer).

### Contract the agent needs

A reusable hook plus UI primitive (names illustrative) that any feature, including the agent card, can drop in:

```ts
type PreviewItem = {
  id: string;
  label: string;          // property, job, route, or issue label
  secondary?: string;     // address or date, no need for a second column if unused
  before: string;
  after: string;
};

type ActionProposal = {
  id: string;             // proposal id
  actionType: string;     // e.g. reassign_visits
  title: string;
  summary: string;
  items: PreviewItem[];
  truncatedCount?: number; // rows not rendered in the card
  count: number;
  previewToken: string;
  idempotencyKey: string;
  expiresAt?: string;
  risk: 'standard' | 'bulk' | 'money' | 'destructive';
  undoSupported: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
  resultHref?: string;    // filled after success, or a predicted destination
};

type ActionResult = {
  status: 'success' | 'failure' | 'stale' | 'forbidden' | 'cancelled';
  updatedCount?: number;
  batchId?: string;
  referenceId?: string;
  errors?: { id?: string; message: string }[];
  resultHref?: string;
  undoSupported: boolean;
  message: string;
};
```

Required behavior:

1. **Preview does not write.** Rendering a proposal or calling a preview function has no operational side effects.
2. **Confirm** is an explicit user gesture (button or labelled keyboard activation). The component calls a caller-supplied `onConfirm(proposal)` and does not itself talk to the model.
3. **Cancel** calls `onCancel` and writes nothing operational.
4. **Stale preview (409)** is a first-class result state: no writes, prompt to preview again.
5. **Result** shows updated count, batch / reference id, errors if any, and a result link.
6. **Undo** is shown only when `undoSupported` is true and a caller-supplied `onUndo` exists. If the API cannot reverse the batch, omit the control. Do not ship a disabled control that looks like it might work, unless the copy clearly says undo is unavailable — prefer omission.
7. **Sheet / compact layout.** The primitive must work inside a right-hand Sheet at 375 px, not only as a full-page wizard. This is the main gap relative to a price-bulk page refactor.
8. **Headless hook.** The agent needs to pass in an already-built `ActionProposal` (from a propose tool) rather than driving a filter form of its own. KAN-215's first adoption stays the price-bulk page; the hook should still accept an externally supplied proposal.
9. **Idempotency key** is part of the proposal and is sent on confirm.
10. **i18n and a11y** as in AC-UX-4 and AC-UX-5. Escape in the Sheet does not confirm.

### Gaps to flag on KAN-215

- The current KAN-215 ticket describes a page-level refactor of price-bulk and does not mention the ops-agent Sheet or a headless proposal object. Those two must be in its SDD.
- Undo for price-bulk is already called out as a possible follow-up (no revert API). Phase B agrees: omit undo for `bulk_price_change` until a revert API exists. KAN-215 should still define the undo slot so `reassign_visits` can use it.
- KAN-215 should accept an `idempotencyKey` on apply, even if price-bulk does not use one today.
- KAN-215 remains blocked as a dependency: this ticket does not reimplement a second preview/confirm widget.

## Requirements

1. Implementation starts only after Gabriel approves this spec, after KAN-202 is available to build on, and after the KAN-215 contract is approved (implementation of this ticket waits for KAN-215 to land, or can share a branch only if KAN-215 is already approved and mid-flight).
2. No new menu item. `Navigation.tsx` is unchanged by this ticket.
3. Propose tools write no operational data. Confirm is the only write path and requires an explicit user click.
4. Writes reuse existing APIs or the same helpers, with the user JWT and RLS, never the service role.
5. `OPS_AGENT_ACTIONS_ENABLED` is off by default. Production env vars are not set in this ticket.
6. The Phase A cap still applies to model calls.
7. Cross-company isolation holds for proposals, confirms, and results.
8. No customer emails or notifications.
9. Any migration is additive, has a rollback file, and is applied only after this spec is approved (and after a backup / rollback is ready, per standing rules).

## Acceptance criteria

- [ ] **AC-1:** With `OPS_AGENT_ACTIONS_ENABLED` off (the default), propose tools and `POST /api/ops-agent/actions/confirm` return a disabled code, no operational row changes, and the Sheet shows no Confirm button. Phase A read-only chat still works when `OPS_AGENT_ENABLED` is on.
- [ ] **AC-2:** Unauthenticated confirm or propose returns 401 and writes nothing.
- [ ] **AC-3:** A role that is not `owner`, `admin`, or `operations` (for example a technician) cannot see the Sheet and receives 403 from propose/confirm, with no writes. (**Role without permission is refused.**)
- [ ] **AC-4:** The model has propose tools only. A simulated or forced “execute” tool call cannot apply a change. Confirm requires a stored proposal and an explicit confirm request. (**Confirm is required.**)
- [ ] **AC-5:** Enter in the composer, a second user message, or closing the Sheet does not apply a pending proposal.
- [ ] **AC-6:** Each of the five actions can be proposed and, after Confirm, applied through the existing capability in the table, with the user's JWT and RLS, no service role.
- [ ] **AC-7:** A stale preview returns 409, writes nothing, and tells the user to preview again.
- [ ] **AC-8:** Confirm is idempotent for the same `idempotency_key` (second request returns the first result, no double apply).
- [ ] **AC-9:** A proposal over the bulk cap is refused with the too-many copy and no writes.
- [ ] **AC-10:** Cross-company isolation: a user in company A cannot preview, confirm, or see company B jobs, routes, issues, prices, or proposals. Covered by E2E. (**Isolation between companies.**)
- [ ] **AC-11:** Audit rows are stored for propose, confirm, cancel, failure, and undo attempts.
- [ ] **AC-12:** No customer email, SMS, or notification is sent by these actions. Completing a job is not offered.
- [ ] **AC-13:** Production Vercel env vars are not changed in this ticket. Enabling actions is documented for Gabriel.
- [ ] **AC-14:** Undo works for actions that declare support (`reassign_visits`, `reschedule_job`, `assign_route`). For `bulk_price_change`, Undo is omitted until a revert API exists.
- [ ] **AC-UX-1 … AC-UX-5:** see Análisis UX previo.

## Data model & API

### Proposed migration (not applied)

Additive only, with a rollback file. Proposed after approval; do not apply against the shared database until Gabriel approves this spec.

New table `cadenza_ops_agent_proposals`:

- `id` UUID PK
- `company_id`, `conversation_id`, `message_id` (nullable), `user_id`
- `action_type` TEXT (check against the known action ids)
- `status` TEXT (`proposed`, `cancelled`, `executing`, `executed`, `failed`, `expired`)
- `proposal` JSONB NOT NULL (the `ActionProposal` payload, including items and before/after)
- `preview_token` TEXT NOT NULL
- `idempotency_key` UUID NOT NULL
- UNIQUE (`company_id`, `idempotency_key`)
- `result` JSONB
- `batch_id` TEXT (nullable; price-bulk and any future batch)
- `undo_supported` BOOLEAN NOT NULL DEFAULT false
- `undone_at` TIMESTAMPTZ
- `expires_at` TIMESTAMPTZ (proposed default: 30 minutes after propose)
- `created_at`, `confirmed_at`, `executed_at`

RLS: office roles of the same company may `SELECT` and `INSERT`; the creating user (or any office role of the same company — open question, see below) may `UPDATE` status and result. No delete policy. `GRANT` only those privileges to `authenticated`. No application code uses the service role.

`cadenza_ops_agent_tool_calls` stays append-only. Confirm/cancel/undo are additional insert rows (`tool_name` such as `confirm_reassign_visits`). No change to the Phase A cap column.

Optional: extend `tool_calls.status` only if we need values beyond `ok` / `error`. Prefer keeping that check as-is and putting lifecycle on the proposals table.

### Rollback (proposal)

```sql
-- rollback/YYYYMMDDHHMMSS_ops_agent_proposals_rollback.sql
DROP TABLE IF EXISTS public.cadenza_ops_agent_proposals;
```

No change to the Phase A tables or `ops_agent_monthly_cap_usd`.

### API (high level)

- Existing `POST /api/ops-agent/chat` — unchanged short-circuit order, plus registration of propose tools only when `OPS_AGENT_ACTIONS_ENABLED` is on and the allow-list includes them.
- `POST /api/ops-agent/actions/confirm` — `{ proposal_id, idempotency_key }`. Auth, role, actions flag, proposal ownership/company, status `proposed`, expiry, preview token re-check, then apply. Does not call the model.
- `POST /api/ops-agent/actions/cancel` — `{ proposal_id }`. Sets `cancelled`. No operational writes.
- `POST /api/ops-agent/actions/undo` — `{ proposal_id, idempotency_key }` for actions that support it.

Propose tools (model-callable, no operational writes): `propose_reassign_visits`, `propose_reschedule_job`, `propose_assign_route`, `propose_resolve_incidencia`, `propose_bulk_price_change`.

## Edge cases

- Actions flag off, Phase A on: read-only answers, no Confirm, confirm API disabled.
- Both flags off: no Sheet (Phase A behavior).
- Cap reached mid-conversation: no new proposals; an already visible proposed card can still be confirmed or cancelled.
- Proposal expired: confirm returns a clear error, no writes.
- Technician A or B not found / ambiguous name: propose tool asks a clarifying question, no proposal card, no writes.
- Target technician is not in the company or is inactive: refuse, no writes.
- `assign_route` does not silently reassign already generated jobs.
- Price-bulk would go negative: reuse the existing 400 and write nothing.
- Schema pending (proposals table not applied): confirm/propose return 503 `SCHEMA_PENDING`, no model-driven write, no operational write.
- Local E2E may use `OPS_AGENT_FAKE_PROVIDER=1` (non-production). Fake mode still enforces confirm, roles, flags, caps, and isolation, and must actually apply (and can undo) on QA tenants for at least one action.
- Cmd/Ctrl-K and Escape never mean Confirm.

## Open questions for Gabriel

1. Is this first action set the right five (reassign visits, reschedule jobs, assign a route's technician, resolve an incidencia, bulk prices)? Anything to add or drop before coding?
2. For reassign/reschedule, should completed and cancelled jobs be skipped (the recommendation) or included?
3. After assigning a route to a technician, should the assistant automatically offer a second proposal to also move today's already generated jobs on that route?
4. Is 100 rows the right cap for job/visit bulk actions? (Price-bulk stays at 5,000, with a compact card and a link to the full page.)
5. May `operations` apply bulk price changes from the assistant, as they already can on the price-bulk page, or should money actions be `owner`/`admin` only?
6. For resolving an incidencia, is the existing review (`resolved` yes, with `review_job_id`) enough, or must the assistant also create a follow-up job? Undo/reopen: include now, or later?
7. Is a single master flag `OPS_AGENT_ACTIONS_ENABLED` (plus an optional allow-list) enough, or do you want a separate off switch per action from day one?
8. Who may confirm or undo a proposal: only the user who asked, or any office role in the same company?
9. Undo for `reassign_visits` / `reschedule_job` / `assign_route` in this ticket, and no undo for price-bulk until a revert API exists — agreed?

## AC → test traceability

| AC | Test file / name |
|----|------------------|
| AC-1 | `admin-portal/src/app/api/ops-agent/actions/__tests__/confirm.test.ts` — flag off returns disabled, no writes; UI: no Confirm button |
| AC-2 | same — unauthenticated 401, no writes |
| AC-3 | route + E2E — technician 403, no writes |
| AC-4 | unit — no execute tool registered; confirm without a proposal / without the confirm route does not write; confirm with a proposal applies once |
| AC-5 | UI/E2E — Enter in composer and closing the Sheet leave rows unchanged |
| AC-6 | unit tests per action wrapping existing helpers; one E2E happy path (reassign visits) |
| AC-7 | unit — stale token 409, rows unchanged |
| AC-8 | unit — second confirm with the same idempotency key does not double-apply |
| AC-9 | unit — over-cap propose refuses, no proposal apply |
| AC-10 | `admin-portal/e2e/ops-agent-actions.spec.ts` — two QA companies; user A cannot confirm or see B's data |
| AC-11 | unit — tool_calls / proposals rows inserted |
| AC-12 | unit — complete-job / send-report tools absent; no mailer called |
| AC-13 | documented in this spec / As built (no automated prod env mutation) |
| AC-14 | unit — undo reapplies previous technician/date/route; price-bulk result omits Undo |
| AC-UX-1 | E2E — no new sidebar item |
| AC-UX-2 | UI/E2E — proposed, executing, success, failure, stale, disabled states |
| AC-UX-3 | screenshots at 375 and 1280 px in the E2E run |
| AC-UX-4 | keyboard: Tab to Confirm, Escape does not confirm |
| AC-UX-5 | en/es keys present; locale-switched labels |

## As built

<!-- Fill on close, after Gabriel approves this spec and implementation ships. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-216
- **Notes / deltas from this spec:** …
- **Env vars Gabriel must set to turn actions on in production:** see plan.md Rollout. This ticket does not set them.
