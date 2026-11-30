# KAN-202 — Ops-agent Phase A: read-only operations copilot

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-202 |
| **Epic** | [KAN-201](https://agasocial.atlassian.net/browse/KAN-201) (Relates to [KAN-28](https://agasocial.atlassian.net/browse/KAN-28)) |
| **Status** | Approved (Gabriel, 2026-11-29) |
| **PR** | _(link when open)_ |

> Privacy: no customer data in this file. Details in Jira.
>
> **Approved:** Gabriel approved this spec on 2026-11-29 with one copy change: the header button label is **Ask Cadenza** / **Preguntar a Cadenza** (⌘K kept). See ADR-006 in `decisions.md`. The schema landed early (see As built / notes).

## Análisis UX previo

This section is the source of truth for the Phase A interface. It was approved by Gabriel on 2026-11-29 (button label changed to Ask Cadenza / Preguntar a Cadenza).

### User and moment

- **Who:** An office user with the role `owner`, `admin`, or `operations`, already signed in to the admin portal.
- **Moment:** Mid-shift, while they are already on another screen (dashboard, today's jobs, open issues, report deliveries, or a property). They have a short operational question and do not want to change pages, hunt through filters, or wait for a report.
- **Who it is not for:** Technicians and any other non-office role. They never see the control and cannot open the panel, including with the keyboard shortcut.
- **When it is absent:** If `OPS_AGENT_ENABLED` is off (the production default), there is no button, no shortcut target, and no panel. The rest of the app looks unchanged.

### Job story

When I am in the office portal looking at today's work, I want to ask a short question about today's jobs, incomplete visits, open issues, report deliveries, or the dashboard summary without leaving the page I am on, so that I can get a read-only answer and get back to the screen I was using. I do not want the assistant to change any jobs, routes, or assignments.

### Flow

1. The office user is on any authenticated admin-portal screen except `/auth/*`.
2. If the kill switch is on and their role is office, they see a compact **Ask Cadenza** button at the right of the sticky header. The sidebar and every menu are unchanged. This is the approved placement for KAN-202; it is not a navigation item. KAN-202 already exists in Jira as this Phase A ticket and must be reused (do not open a second ticket for the same work).
3. They open the assistant in one of two ways:
   - Click **Ask Cadenza** in the header, or
   - Press **Cmd+K** (macOS) / **Ctrl+K** (Windows/Linux) while focus is in the app (not inside a plain text field where the user is typing a letter-K shortcut conflict; if focus is in an input, the shortcut should still open the assistant only when the modifier keys are held, which does not type a character).
4. A right-hand **Sheet** (side drawer) slides over the current page. The current route, the sidebar, and the page content stay as they were. The composer is focused.
5. **Empty:** The panel shows short helper text and an empty transcript. The user types a question and sends it (Enter, or the Send button). Shift+Enter inserts a new line.
6. **Loading:** The user bubble stays visible. A pending assistant row appears. Send is disabled until the turn finishes. Tokens may stream into the assistant row.
7. The assistant may call read-only tools and then answer. The user can ask a follow-up in the same conversation.
8. The user closes the Sheet with the X control, Escape, clicking the header button again, or pressing Cmd/Ctrl-K again. Reopening in the same session restores the current conversation.
9. If the monthly company cost cap is already reached, opening the Sheet or sending a question shows the cap-reached state. The model is not called. The composer is disabled.
10. If the flag is off, steps 2–9 never appear.

### Navigation placement

- **Approved nav for KAN-202:** a global control in the existing sticky header (`Navbar`), right-aligned, plus the Cmd/Ctrl-K shortcut. Not a sidebar item, not a user-menu item, and not a new primary route.
- `Navigation.tsx` is not modified. Gabriel is preparing a separate navigation proposal.
- There is no `/ops-agent` page as the entry in Phase A. The Sheet overlays whatever page is already open.

### Text wireframe of the Sheet

Header (flag on, office role):

```
[ hamburger (mobile) ]  Cadenza                 [ Ask Cadenza  ⌘K ]
---------------------------------------------------- sticky header ----
```

Sheet closed: the current page is unchanged, plus that header button.

Sheet open (empty):

```
+-- current page (unchanged) -------------+  +-- Sheet: Operations assistant --+
|                                         |  | Operations assistant         [X]|
|  Dashboard / jobs / issues / etc.       |  |---------------------------------|
|                                         |  |                                 |
|                                         |  |  Ask about today's jobs,        |
|                                         |  |  incomplete visits, open        |
|                                         |  |  issues, report deliveries,     |
|                                         |  |  or the dashboard summary.      |
|                                         |  |  The assistant cannot change    |
|                                         |  |  jobs or assignments.           |
|                                         |  |                                 |
|                                         |  |---------------------------------|
|                                         |  | [ Type a question…     ]  [Send]|
+-----------------------------------------+  +---------------------------------+
```

Sheet open (loading):

```
| You: How many open issues are older than a week? |
| Assistant: · · ·  (pending / streaming)          |
| [ Type a question…     ]  [Send]  — Send disabled
```

Sheet open (cap reached):

```
| The operations assistant has reached this        |
| company's monthly cost limit. It will be         |
| available again next month, or an owner can      |
| raise the cap.                                   |
| [ composer disabled ]                            |
```

### Empty, loading, error, cap-reached, and disabled states

| State | What the user sees |
|-------|--------------------|
| **Empty** | Helper text in the Sheet (see copy below); empty transcript; enabled composer; Send enabled when the field is non-empty. |
| **Loading** | User bubble remains; pending or streaming assistant row; Send disabled until the turn finishes. |
| **Error** (network / 5xx / tool failure surfaced to the user) | An inline error in the transcript using the error copy. Composer stays enabled so they can retry. No implication that any data was changed. |
| **Cap reached** | The cap-reached copy in the Sheet. Composer disabled. The model is not called. The attempt is logged. |
| **Disabled** (flag off, or role is not office, or signed out) | No header button. Cmd/Ctrl-K does not open a panel. A direct `POST /api/ops-agent/chat` returns 401 (signed out) or 403 (forbidden or `OPS_AGENT_DISABLED`). The model and tools are not called. |
| **No results** | A normal assistant answer that nothing matched (for example no incomplete visits today). Not an error state. |
| **Unauthorized mid-session** | If the session expires while the Sheet is open, show the sign-in copy and do not call the model. |

### Copy (en / es)

User-visible strings. Implementation uses `messages/en.json` and `messages/es.json` with keys such as `opsAgent_*`. No customer or person names in the copy.

| Key | English | Español |
|-----|---------|---------|
| `opsAgent_button` | Ask Cadenza | Preguntar a Cadenza |
| `opsAgent_buttonAria` | Open the Cadenza assistant (Control or Command K) | Abrir el asistente de Cadenza (Control o Comando K) |
| `opsAgent_shortcutHint` | ⌘K | ⌘K |
| `opsAgent_title` | Operations assistant | Asistente de operaciones |
| `opsAgent_close` | Close | Cerrar |
| `opsAgent_emptyTitle` | Ask about today's work | Pregunta por el trabajo de hoy |
| `opsAgent_emptyBody` | Ask about today's jobs, incomplete visits, open issues, report deliveries, or the dashboard summary. The assistant can only read this information. It cannot change jobs or assignments. | Pregunta por los trabajos de hoy, las visitas incompletas, las incidencias abiertas, las entregas de reportes o el resumen del dashboard. El asistente solo puede leer esta información. No puede cambiar trabajos ni asignaciones. |
| `opsAgent_placeholder` | Type a question… | Escribe una pregunta… |
| `opsAgent_send` | Send | Enviar |
| `opsAgent_loading` | Looking that up… | Consultando… |
| `opsAgent_error` | The assistant could not answer that question. You can try again. Nothing in your data was changed. | El asistente no pudo responder esa pregunta. Puedes intentarlo de nuevo. No se cambió nada en tus datos. |
| `opsAgent_capReached` | The operations assistant has reached this company's monthly cost limit. It will be available again next month, or an owner can raise the cap. | El asistente de operaciones alcanzó el límite de costo mensual de esta empresa. Volverá a estar disponible el mes que viene, o un propietario puede subir el tope. |
| `opsAgent_disabled` | The operations assistant is turned off. | El asistente de operaciones está desactivado. |
| `opsAgent_forbidden` | You do not have access to the operations assistant. | No tienes acceso al asistente de operaciones. |
| `opsAgent_signedOut` | Sign in again to use the operations assistant. | Vuelve a iniciar sesión para usar el asistente de operaciones. |

### UX acceptance criteria

- [ ] **AC-UX-1:** KAN-202's entry is a global header button only. There is no new item in the sidebar or in any menu. `Navigation.tsx` is unchanged.
- [ ] **AC-UX-2:** For an office user with the flag on, clicking the header button or pressing Cmd/Ctrl-K opens a right-hand Sheet. The same button, the same shortcut, Escape, or the close control closes it. For any other role, or when the flag is off, the button is hidden and the shortcut does not open a panel.
- [ ] **AC-UX-3:** The Sheet matches the wireframe: title, close control, transcript, composer at the bottom. It overlays the current page. The current route and the sidebar do not change.
- [ ] **AC-UX-4:** Empty, loading, error, cap-reached, and disabled states match the table above. Cap-reached and disabled never call the model.
- [ ] **AC-UX-5:** All user-visible strings exist in English and Spanish and follow the active locale, using the copy table above (wording may be tightened in implementation only with Gabriel's OK).

## Problem

Office staff (owners, admins, operations) already have today's jobs, incomplete visits, open issues, report deliveries, and the dashboard in separate screens. They need a read-only assistant in the admin portal that can answer questions about that same data without leaving the current page and without changing any records.

## Scope

### In scope

- A global header button and Cmd/Ctrl-K shortcut that open a right-hand Sheet, visible only to `owner`, `admin`, and `operations`, and only when `OPS_AGENT_ENABLED` is on.
- `POST /api/ops-agent/chat` using the AI SDK with tool calling through **Vercel AI Gateway and OIDC only** (no `GROQ_API_KEY`, no direct Groq, no other provider keys).
- Read-only tools that wrap existing APIs / the same queries those APIs use:
  - today's jobs (`GET /api/jobs` for the local current date)
  - incomplete visits (jobs in a date range, default today, whose status is not `completed` or `cancelled`)
  - open issues (`GET /api/open-issues`)
  - report deliveries (`GET /api/report-deliveries`)
  - dashboard summary (`GET /api/dashboard`)
- All data access uses the caller's JWT and RLS. No service role.
- Kill switch `OPS_AGENT_ENABLED`, off by default.
- Per-company monthly cost cap (default USD 5, column `ops_agent_monthly_cap_usd`).
- Append-only log of conversations, messages (with token/cost estimates), and tool calls.
- Unit tests and local E2E against Development with QA tenants only (flag on only in the local test run).

### Non-goals

- Adding any item to the admin-portal sidebar or any menu.
- A dedicated `/ops-agent` route as the primary entry (the entry is the header button, Cmd/Ctrl-K, and the Sheet).
- Write tools, or actions with preview/confirm (epic Phase B).
- Payroll and exceptions (Phase C, after KAN-158 and KAN-159).
- Proactive alerts (Phase D).
- Email to anyone, including customers.
- Changing Vercel production environment variables.
- Migrating voice notes off Groq (a parallel job). A small shared Gateway helper may be added here for the ops agent after spec approval; voice notes can adopt it later from `develop`. Do not edit other worktrees.

## Requirements

1. Role gate: only office roles see the button, can use Cmd/Ctrl-K, and may call the endpoint; any other authenticated role gets 403; unauthenticated requests get 401.
2. When `OPS_AGENT_ENABLED` is off (unset or any value other than `1` / `true` / `yes`), the button is hidden, the shortcut does nothing, the endpoint returns disabled, and **neither the model nor any tool is called**.
3. Once the company cap is reached, the agent tells the user clearly, **does not call the model**, and logs the attempt.
4. Tools are read-only wrappers. A prompt such as "move one technician's visits to another" executes no writes.
5. Cross-company isolation is enforced by RLS and is covered by E2E (a user in company A must not see company B data in answers or logs).
6. The model is addressed as a Gateway `provider/model` string. Authentication is OIDC (`VERCEL_OIDC_TOKEN` on Vercel and from `vercel env pull` locally). The ops-agent code must not import `@ai-sdk/groq` or read `GROQ_API_KEY`.
7. Conversations and tool calls are persisted for the caller's company, readable by office roles of that company only.
8. The UI follows the Análisis UX previo and AC-UX-1..5. After `.cursor/skills/cadenza-ux` lands on `develop`, implementation must follow that skill as well.

## Acceptance criteria

- [ ] **AC-1:** Only `owner`, `admin`, and `operations` see the header button and can use the Sheet. Any other role does not see the button, the shortcut does not open a panel, and `POST /api/ops-agent/chat` returns 403. The sidebar/menu is unchanged.
- [ ] **AC-2:** `POST /api/ops-agent/chat` without authentication returns 401.
- [ ] **AC-3:** With `OPS_AGENT_ENABLED` off (the default), the endpoint returns disabled (403 with a clear code such as `OPS_AGENT_DISABLED`), the button is not shown, Cmd/Ctrl-K does not open a panel, and neither the model nor any tool is called.
- [ ] **AC-4:** The agent can answer from read-only tools that wrap today's jobs, incomplete visits, open issues, report deliveries, and the dashboard summary. There are no write tools.
- [ ] **AC-5:** All data queries run with the user's JWT and RLS. The ops-agent path does not use the service role.
- [ ] **AC-6:** When the company is at or over the monthly cost cap, the Sheet shows a clear message that the assistant is paused, the model is not called, and the request is logged.
- [ ] **AC-7:** Each conversation and each tool call is stored in the log (who, when, which tool, high-level result).
- [ ] **AC-8:** Model calls go through Vercel AI Gateway with OIDC only. No `GROQ_API_KEY`, no direct Groq, and no other provider keys are added.
- [ ] **AC-9:** Production env vars in Vercel are not changed in this ticket. Enabling the feature is documented for Gabriel.
- [ ] **AC-10:** Cross-company isolation is covered by E2E (QA tenants only).
- [ ] **AC-11:** Zero writes: a request to move one technician's visits to another changes no jobs, routes, or assignments.
- [ ] **AC-UX-1** … **AC-UX-5:** as specified in Análisis UX previo.

## Data model & API

Additive migration (plus a rollback file). All new tables have RLS enabled.

- `cadenza_companies.ops_agent_monthly_cap_usd` — `numeric`, not null, default `5`.
- `cadenza_ops_agent_conversations` — `id`, `company_id`, `user_id`, `created_at`, `updated_at`.
- `cadenza_ops_agent_messages` — `id`, `conversation_id`, `company_id`, `user_id`, `role` (`user` / `assistant` / `system`), `content`, `model_id`, `input_tokens`, `output_tokens`, `cost_usd`, `created_at`.
- `cadenza_ops_agent_tool_calls` — `id`, `conversation_id`, `message_id`, `company_id`, `user_id`, `tool_name`, `arguments` (jsonb), `result_summary` (jsonb), `status` (`ok` / `error`), `created_at`.

RLS: office roles (`owner`, `admin`, `operations`) of the same company may `SELECT` and `INSERT` (append-only; no update/delete policies for messages and tool calls). `GRANT` only those privileges to `authenticated`. No application code uses the service role to read or write these tables.

API:

- `POST /api/ops-agent/chat` — office JWT required. Body: conversation id (optional) and messages. Streams an AI SDK UI message response when allowed. Short-circuits **before** tools or the model when unauthenticated, forbidden, flag off, or over cap.
- Optional `GET /api/ops-agent/status` — `{ enabled: boolean }` for the header button. Still 401 without auth; `enabled` is false when the flag is off or the role is not office (or simply 403 for non-office). Must not call the model.

Default model: `anthropic/claude-haiku-5.5` (confirmed in the live Gateway catalog on 2026-11-29, supports tool use). Override with `OPS_AGENT_MODEL`. Cost is estimated from Gateway/AI SDK usage and a small pricing table, then added to the company month-to-date total.

## Edge cases

- Flag off in production: smoke tests expect 401 without auth and a disabled response with the flag off. The model is never reached.
- Cap exactly equal to the limit: treated as over cap (`>=`).
- Schema not applied yet: endpoint returns a controlled 503 (`SCHEMA_PENDING`), no model call.
- Tool error: logged as `error`; the assistant explains that the data could not be loaded; still no writes.
- Local E2E may use `OPS_AGENT_FAKE_PROVIDER=1` (non-production only) so the suite does not depend on live Gateway credits. Fake mode still must not write data and still enforces role, flag, cap, and company isolation.
- OIDC token missing locally: document `vercel env pull`. Do not fall back to Groq.
- Cmd/Ctrl-K is not currently used in the admin portal. If a later navigation proposal wants the same shortcut, that proposal must resolve the conflict; Phase A uses it for this Sheet.

## AC → test traceability

| AC | Test file / name |
|----|------------------|
| AC-1 | `admin-portal/src/app/api/ops-agent/chat/__tests__/route.test.ts` — office allowed, other roles 403; UI test that the header button is hidden for a technician and that `Navigation` gains no item |
| AC-2 | same route test — unauthenticated 401 |
| AC-3 | route + unit tests: flag off returns disabled and mocked model/tool functions are not called; button hidden; shortcut does not open the Sheet |
| AC-4 | unit tests for each read-only tool wrapping existing list/query helpers |
| AC-5 | unit tests that tools receive the user-scoped Supabase client, never `supabaseAdmin` |
| AC-6 | unit + route tests: over cap returns a clear message, model not called, attempt logged |
| AC-7 | unit tests for conversation / tool-call log inserts |
| AC-8 | unit test: model id is a Gateway `provider/model` string; ops-agent modules do not import `@ai-sdk/groq` or read `GROQ_API_KEY` |
| AC-9 | documented in this spec / As built (no automated prod env mutation) |
| AC-10 | `admin-portal/e2e/ops-agent.spec.ts` — two QA companies; user A does not see company B data |
| AC-11 | unit + E2E: a “reassign visits from one technician to another” prompt leaves job rows unchanged |
| AC-UX-1 | UI/E2E: no sidebar or menu item; header button only |
| AC-UX-2 | UI/E2E: click and Cmd/Ctrl-K open and close the Sheet; hidden/inert when ineligible or flag off |
| AC-UX-3 | UI/E2E: Sheet layout and current route unchanged |
| AC-UX-4 | UI/E2E: empty, loading, error, cap-reached, disabled states |
| AC-UX-5 | presence of en/es keys; locale-switched labels in E2E or a unit/i18n check |

## As built

- **What shipped:** Phase A of the read-only operations assistant in the admin portal. Office roles (owner, admin, operations) open it from a header button (**Ask Cadenza ⌘K** / **Preguntar a Cadenza ⌘K**) or Cmd/Ctrl-K into a non-modal right-hand Sheet titled “Operations assistant” / “Asistente de operaciones”. It is not a menu item (`Navigation.tsx` unchanged). The feature is off by default (`OPS_AGENT_ENABLED` accepted only as `1` / `true` / `yes` via the shared `isEnvFlagEnabled()` helper from KAN-203). Usage is capped at $5/month per company. Five read-only tools (today’s jobs, incomplete visits, open issues, report deliveries, dashboard summary) run with the user’s JWT + RLS, never the service role. Model calls go through the Vercel AI Gateway + OIDC only (default `anthropic/claude-haiku-5.5`, overridable with `OPS_AGENT_MODEL`). Conversations, messages, and tool calls are logged. No production env vars were changed in this ticket; the assistant stays off until Gabriel sets `OPS_AGENT_ENABLED`.
- **PR:** [#77](https://github.com/AGASocial/caicos-pool-service/pull/77) → `develop` (`5bcfb2b`); [#78](https://github.com/AGASocial/caicos-pool-service/pull/78) → `main` (`b2a9cec`).
- **Production:** Vercel deploy `dpl_2Zzxy8m9BkaVHp4kWqmxrmBczDHb` READY on `admin.cadenzaops.com`. Inspector: https://vercel.com/agasocial/cadenza.app/2Zzxy8m9BkaVHp4kWqmxrmBczDHb
- **Smoke (2026-11-30, America/Chicago):** `GET /login` → 307 then 200 (HTML login at `/es/auth/login`); `GET /api/billing/plans` → 200 (6 plans); unauthenticated `POST /api/ops-agent/chat` → 401 (`UNAUTHORIZED`); unauthenticated `GET /api/ops-agent/status` → 401.
- **E2E:** Local Playwright `e2e/ops-agent.spec.ts` 9/9 against Development (headless_shell, QA/qa-billing tenants only; no customer email; no real charges). Video: https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-202-ops-agent.mp4 — GIF on `e2e-media`. The suite is skipped in CI because the flag is off on preview/prod.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-202
- **Env vars Gabriel must set to turn it on in production:** this ticket does not set them.
  - `OPS_AGENT_ENABLED=true` (or `1` / `yes`) to turn the assistant on; leave unset to keep it off
  - `OPS_AGENT_MODEL` — optional; default `anthropic/claude-haiku-5.5`
  - `OPS_AGENT_MONTHLY_CAP_USD` — optional override of the $5 company cap
  - OIDC / `VERCEL_OIDC_TOKEN` for the AI Gateway. Do not add `GROQ_API_KEY`. `AI_GATEWAY_API_KEY` is not required on Vercel if OIDC works.
- **Notes / deltas from this spec:**
  - The approved header label is Ask Cadenza / Preguntar a Cadenza (ADR-006); the Sheet title stayed Operations assistant / Asistente de operaciones.
  - After KAN-203 landed, the flag uses `isEnvFlagEnabled()` rather than a one-off parser.
  - The non-modal Sheet has no dimming overlay so the header button stays reachable; slide and spinner honor `prefers-reduced-motion`.
  - Adding `@ai-sdk/react` initially dropped `next-intl`’s nested `@swc/helpers@0.5.24` and broke CI `npm ci`; the nested entry was restored (same break as KAN-203 / KAN-212).
  - Unit-test fixture `TODAY` is `formatLocalYmd(new Date())`, matching the chat route when the client omits `localDate` (a hardcoded `2026-11-29` failed in CI on the 30th).
  - Preview E2E on #77 failed only on the known flakes: `billing-dunning` (Standard active timeout) and `billing-stripe` Free→Standard upgrade via webhook. `full-flow` including the live status board passed. Those are not KAN-202 regressions.
  - The log-tables migration `20261129220000_ops_agent_logs` was applied to the shared Development database before approval (rollback present); this release did not apply a new migration.


### Bugfix (2026-11-30): formatted Markdown, Cadenza Sheet title, issue links

Requested by Gabriel after testing in production (the model already answered; OIDC and the Gateway were fine). Assistant replies now render as safe Markdown (bold, lists, sanitized links; no raw HTML). The Sheet title is **Ask Cadenza** / **Preguntar a Cadenza**. Open-issue rows include `href` to `/jobs/<id>` and are written as internal Markdown links. See `decisions.md` ADR-007.

- **PR:** [#81](https://github.com/AGASocial/caicos-pool-service/pull/81) → `develop` (`e9a7a44`); [#82](https://github.com/AGASocial/caicos-pool-service/pull/82) → `main` (`6382122`).
- **Production:** Vercel deploy `dpl_FXFaqpNeayvgBzq2XCszFoiLXgin` READY on `admin.cadenzaops.com`. Inspector: https://vercel.com/agasocial/cadenza.app/FXFaqpNeayvgBzq2XCszFoiLXgin
- **Smoke (2026-11-30, America/Chicago):** `GET /login` → 307 then 200 (HTML login at `/es/auth/login`); `GET /api/billing/plans` → 200 (6 plans); unauthenticated `POST /api/ops-agent/chat` → 401 (`UNAUTHORIZED`).
- **E2E:** Local Playwright `e2e/ops-agent.spec.ts` 9/9 against Development. Panel screenshot, MP4, and GIF: https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-202-markdown-panel.png — https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-202-markdown.mp4
- **CI:** Core checks on #81 were green (Admin Portal CI, unit tests, lint). Preview E2E failed only on the known flakes: `billing-dunning` (Standard active timeout) and `billing-stripe` Free→Standard upgrade via webhook. `full-flow` including the live status board passed.
- No migrations and no env changes in this follow-up.

### Early work (before this approval hold)

These steps happened before the rule “spec must be approved by Gabriel before coding” was received. Approval was given on 2026-11-29 and implementation resumed.

- Jira epic [KAN-201](https://agasocial.atlassian.net/browse/KAN-201) and Phase A task [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) already exist and are reused (no duplicate tickets).
- This SDD folder was first pushed on `feat/kan-202-ops-agent`, then expanded with this Análisis UX previo.
- Additive migration `supabase/migrations/20261129220000_ops_agent_logs.sql` was committed and applied to the shared Supabase project. Rollback is in `supabase/migrations/rollback/20261129220000_ops_agent_logs_rollback.sql`. The new tables are empty. No production env vars were changed. Application code that had started in the worktree was discarded and was not pushed.
