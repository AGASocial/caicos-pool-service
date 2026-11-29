# KAN-202 — Ops-agent Phase A: read-only operations copilot

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-202 |
| **Epic** | [KAN-201](https://agasocial.atlassian.net/browse/KAN-201) (Relates to [KAN-28](https://agasocial.atlassian.net/browse/KAN-28)) |
| **Status** | Approved |
| **PR** | _(link when open)_ |

> Privacy: no customer data in this file. Details in Jira.

## UX analysis

This section is written before the implementation plan. The chat is a global panel, not a page and not a navigation item.

### User flow

1. An owner, admin, or operations user signs in and lands on any authenticated admin-portal screen (dashboard, jobs, reports, and so on).
2. If `OPS_AGENT_ENABLED` is on, a compact **Ask operations** button is visible in the sticky header, on the right, on every authenticated page except `/auth/*`. Technicians and other non-office roles never see it.
3. The user clicks the button (or uses a keyboard shortcut such as `Cmd/Ctrl+J` if implemented). A right-hand side panel opens over the current page. The page itself and the sidebar do not change.
4. Empty state: a short prompt explains that the assistant can answer questions about today's work, incomplete visits, open issues, report deliveries, and the dashboard summary. A text field and Send button sit at the bottom.
5. The user types a question and sends it. A pending assistant row appears (loading). The assistant may call read-only tools, then stream a reply.
6. If the monthly company cost cap is already reached, the panel shows a clear message that the assistant is paused until the next period. The model is not called.
7. The user can close the panel (X, Escape, or clicking the header button again). Reopening keeps the current conversation in the session.
8. If the flag is off (the production default), the header button is not rendered at all.

### Where it lives in navigation

- **Not in the sidebar and not in any menu.** `Navigation.tsx` is unchanged. Gabriel is preparing a separate navigation proposal.
- The entry point is a **global header button** on the existing sticky top bar (`Navbar`), right-aligned, so it is available from every office screen without adding a route or a nav item.
- The conversation opens as a **right-hand side panel** (drawer) over the current page. It is not a dedicated `/ops-agent` page in this phase.

### Text wireframe

Header (authenticated office user, flag on):

```
[ hamburger (mobile) ]  Cadenza                          [ Ask operations 💬 ]
------------------------------------------------------------ sticky header --
```

Panel closed: the page looks as it does today, plus that header button.

Panel open (empty):

```
+-- page content (dimmed or pushed) ------+  +-- Operations assistant ------+
|                                         |  | Operations assistant      [X]|
|  (current screen unchanged:             |  |------------------------------|
|   dashboard, jobs, etc.)                |  |                              |
|                                         |  |  Ask about today's jobs,     |
|                                         |  |  incomplete visits, open     |
|                                         |  |  issues, report deliveries,  |
|                                         |  |  or the dashboard summary.   |
|                                         |  |                              |
|                                         |  |------------------------------|
|                                         |  | [ Type a question…    ] [➤]  |
+-----------------------------------------+  +------------------------------+
```

Panel open (loading after a send):

```
| You: How many open issues are older     |
|      than a week?                       |
| Assistant: … (typing / skeleton)        |
| [ Type a question…    ] [➤]   (send disabled while in flight)
```

Panel open (cost cap reached):

```
| The operations assistant has reached    |
| this company's monthly cost limit. It   |
| will be available again next month, or  |
| an owner can raise the cap.             |
| [ Type a question…    ] [➤]  (composer disabled)
```

### Empty, loading, and error states

| State | What the user sees |
|-------|--------------------|
| **Empty** | Short helper text in the panel; empty transcript; enabled composer. |
| **Loading** | Pending assistant placeholder or streamed tokens; Send disabled until the turn finishes; previously sent user bubble stays visible. |
| **Error (network / 5xx)** | An inline error in the transcript: the question could not be answered. Composer stays enabled so the user can retry. Nothing is implied to have changed in the data. |
| **Unauthorized / forbidden (401 / 403)** | Button hidden for anonymous and non-office users. If a stale session hits the endpoint, the panel shows a sign-in or permission message and does not call the model. |
| **Flag off** | Button and panel are not rendered. A direct `POST /api/ops-agent/chat` returns a disabled error; the model and tools are not called. |
| **Cost cap reached** | A clear, non-technical message in the panel. Composer disabled. The model is not called. The attempt is logged. |
| **No results** | The assistant says it found nothing matching the question (for example no incomplete visits today). That is a normal answer, not an error. |

## Problem

Office staff (owners, admins, operations) already have today's jobs, incomplete visits, open issues, report deliveries, and the dashboard in separate screens. They need a read-only assistant in the admin portal that can answer questions about that same data without leaving the current page and without changing any records.

## Scope

### In scope

- A global header button that opens a side panel chat, visible only to `owner`, `admin`, and `operations`, and only when `OPS_AGENT_ENABLED` is on.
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
- A dedicated `/ops-agent` route as the primary entry (the entry is the header button + panel).
- Write tools, or actions with preview/confirm (epic Phase B).
- Payroll and exceptions (Phase C, after KAN-158 and KAN-159).
- Proactive alerts (Phase D).
- Email to anyone, including customers.
- Changing Vercel production environment variables.
- Migrating voice notes off Groq (a parallel job). A small shared Gateway helper may be added here for the ops agent; voice notes can adopt it later from `develop`. Do not edit other worktrees.

## Requirements

1. Role gate: only office roles see the button and may call the endpoint; any other authenticated role gets 403; unauthenticated requests get 401.
2. When `OPS_AGENT_ENABLED` is off (unset or any value other than `1` / `true` / `yes`), the button is hidden, the endpoint returns disabled, and **neither the model nor any tool is called**.
3. Once the company cap is reached, the agent tells the user clearly, **does not call the model**, and logs the attempt.
4. Tools are read-only wrappers. A prompt such as "move one technician's visits to another" executes no writes.
5. Cross-company isolation is enforced by RLS and is covered by E2E (a user in company A must not see company B data in answers or logs).
6. The model is addressed as a Gateway `provider/model` string. Authentication is OIDC (`VERCEL_OIDC_TOKEN` on Vercel and from `vercel env pull` locally). The ops-agent code must not import `@ai-sdk/groq` or read `GROQ_API_KEY`.
7. Conversations and tool calls are persisted for the caller's company, readable by office roles of that company only.

## Acceptance criteria

- [ ] **AC-1:** Only `owner`, `admin`, and `operations` see the header button and can use the panel. Any other role does not see the button, and `POST /api/ops-agent/chat` returns 403. The sidebar/menu is unchanged.
- [ ] **AC-2:** `POST /api/ops-agent/chat` without authentication returns 401.
- [ ] **AC-3:** With `OPS_AGENT_ENABLED` off (the default), the endpoint returns disabled (403 with a clear code such as `OPS_AGENT_DISABLED`), the button is not shown, and neither the model nor any tool is called.
- [ ] **AC-4:** The agent can answer from read-only tools that wrap today's jobs, incomplete visits, open issues, report deliveries, and the dashboard summary. There are no write tools.
- [ ] **AC-5:** All data queries run with the user's JWT and RLS. The ops-agent path does not use the service role.
- [ ] **AC-6:** When the company is at or over the monthly cost cap, the panel shows a clear message that the assistant is paused, the model is not called, and the request is logged.
- [ ] **AC-7:** Each conversation and each tool call is stored in the log (who, when, which tool, high-level result).
- [ ] **AC-8:** Model calls go through Vercel AI Gateway with OIDC only. No `GROQ_API_KEY`, no direct Groq, and no other provider keys are added.
- [ ] **AC-9:** Production env vars in Vercel are not changed in this ticket. Enabling the feature is documented for Gabriel.
- [ ] **AC-10:** Cross-company isolation is covered by E2E (QA tenants only).
- [ ] **AC-11:** Zero writes: a request to move one technician's visits to another changes no jobs, routes, or assignments.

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

## AC → test traceability

| AC | Test file / name |
|----|------------------|
| AC-1 | `admin-portal/src/app/api/ops-agent/chat/__tests__/route.test.ts` — office allowed, other roles 403; UI test that the header button is hidden for a technician and that `Navigation` gains no item |
| AC-2 | same route test — unauthenticated 401 |
| AC-3 | route + unit tests: flag off returns disabled and mocked model/tool functions are not called; button hidden |
| AC-4 | unit tests for each read-only tool wrapping existing list/query helpers |
| AC-5 | unit tests that tools receive the user-scoped Supabase client, never `supabaseAdmin` |
| AC-6 | unit + route tests: over cap returns a clear message, model not called, attempt logged |
| AC-7 | unit tests for conversation / tool-call log inserts |
| AC-8 | unit test: model id is a Gateway `provider/model` string; ops-agent modules do not import `@ai-sdk/groq` or read `GROQ_API_KEY` |
| AC-9 | documented in this spec / As built (no automated prod env mutation) |
| AC-10 | `admin-portal/e2e/ops-agent.spec.ts` — two QA companies; user A does not see company B data |
| AC-11 | unit + E2E: a “reassign visits from one technician to another” prompt leaves job rows unchanged |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-202
- **Notes / deltas from this spec:** …
- **Env vars Gabriel must set to turn it on in production:** see plan.md Rollout. This ticket does not set them.
