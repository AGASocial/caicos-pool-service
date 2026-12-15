# KAN-291 — Accurate answers from Preguntar a Cadenza (ops agent)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-291 |
| **Epic** | [KAN-201](https://agasocial.atlassian.net/browse/KAN-201) |
| **Related** | [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) Phase A shipped; [KAN-203](https://agasocial.atlassian.net/browse/KAN-203) AI Gateway; [KAN-217](https://agasocial.atlassian.net/browse/KAN-217) mentions |
| **Status** | Approved by Gabriel (Dec 15 2026) — implementing (query-builder, no migration) |
| **OpenSpec** | `openspec/changes/kan-291-agent-accurate-queries/` |
| **PR** | _(none — docs branch only)_ |

> Privacy: no customer or staff data in this file. Details in Jira.
>
> Gabriel’s requirement: **lo que muestre el agente tiene que ser accurate.** Spec only: no app code, no migrations applied, no DB / Vercel / production changes in this work.

## Problem

The operations assistant (**Ask Cadenza** / **Preguntar a Cadenza**) answers from read-only tools defined in `admin-portal/src/lib/ops-agent/tools.ts`, invoked by `POST /api/ops-agent/chat` (`admin-portal/src/app/api/ops-agent/chat/route.ts`) via `streamText` with a plain Gateway `provider/model` string (OIDC — see `admin-portal/src/lib/ai/gateway.ts`, KAN-203).

Today several tools:

1. Load a **bounded fetch** (for example `fetchJobsInRange(..., { limit: 200 })` in `admin-portal/src/lib/jobs-list.ts`).
2. Derive **totals / `by_status` in memory** over that fetch.
3. Then **`capRows` to `MAX_TOOL_ROWS` (25)** before returning sample rows to the model.

If matching rows exceed the fetch or the 25-row sample, the model can report a partial total or list as if it were complete. That fails Gabriel’s accuracy bar.

## Scope

### In scope

1. **Tool inventory** (below) with current limits, filters, aggregation behavior, and proposed change per tool.
2. **Server-side filters** applied before returning rows: technician, date range, visit type, customer/pool (property), status — always `company_id`-scoped and RLS-safe (caller JWT; no service role).
3. **Counts and sums in SQL** (or Supabase RPC/views if approved) — never over a truncated slice.
4. **Truncation contract**: tools return `total_count` + `truncated`; system prompt forces honesty when partial.
5. **Accuracy tests**: unit tests per tool + evals vs SQL ground truth on QA seed (QA tenants only). Token/cost notes for larger results.
6. UX analysis for how truncated / filtered answers appear in the existing Sheet (no new menu item).

### Non-goals

- KAN-216 write/action tools.
- New admin-portal menu / sidebar items (`Navigation.tsx` unchanged).
- Applying migrations/RPCs, flipping `OPS_AGENT_ENABLED`, or changing Vercel/Supabase production settings.
- Real customer data in fixtures or artifacts.

## Code anchors (as of `origin/develop`)

| Path | Role |
|------|------|
| `admin-portal/src/lib/ops-agent/tools.ts` | Five read-only tools; `MAX_TOOL_ROWS = 25`; `capRows` |
| `admin-portal/src/lib/ops-agent/prompt.ts` | `buildOpsAgentInstructions` — no truncation honesty today |
| `admin-portal/src/app/api/ops-agent/chat/route.ts` | Auth, cap, Gateway `streamText`, tools wiring |
| `admin-portal/src/lib/ai/gateway.ts` | OIDC Gateway model id + cost estimate |
| `admin-portal/src/lib/jobs-list.ts` | `fetchJobsInRange` — date range, `excludeStatuses`, `limit`; no technician/property/status include filters |
| `admin-portal/src/lib/open-issues.ts` | Open issues queue; tool filters `min_days` only |
| `admin-portal/src/lib/customer-reports/delivery-log-fetch.ts` | Paginated deliveries with SQL `count: 'exact'` + `unsentCount` |
| `admin-portal/src/lib/server-data.ts` | Dashboard stats (SQL counts) + pending/issue samples capped at 8 |

## Tool inventory (current → proposed)

| # | Tool | Current row / sample cap | Upstream fetch / query limit | Filters supported today | Aggregates today? | Accurate over full set? | Proposed change |
|---|------|--------------------------|------------------------------|-------------------------|-------------------|-------------------------|-----------------|
| 1 | `get_todays_jobs` | **25** (`capRows`) | `fetchJobsInRange` **limit 200**, date = `today` | None on tool (implicit today + company) | `by_status` + `total` in memory over ≤200 | **No** if >200 jobs today or if model treats 25 rows as complete | Add optional filters (technician, status, property/pool, visit type). Compute `total_count` and `by_status` with SQL/`count: 'exact'` (or approved RPC) over the filtered set. Return ≤25 sample rows + `truncated`. Prefer query-builder; no migration if possible. |
| 2 | `get_incomplete_visits` | **25** | fetch **200**; excludes `completed`/`cancelled` | `date_from`, `date_to` | `total` = fetched length | **No** if >200 incomplete in range | Same filter set as jobs + keep date range. SQL `total_count`; sample ≤25; `truncated`. |
| 3 | `get_open_issues` | **25** | Loads full open set then `min_days` in memory | `min_days` | `total` = filtered length | **Mostly** for total if fetch is complete; list still truncated without honesty in prompt | Add technician / property / urgency filters server-side where cheap. Keep accurate `total_count`; always set `truncated`; prompt honesty. Avoid loading unbounded issue payloads into the model. |
| 4 | `get_report_deliveries` | **≤25** (tool `limit` max = `MAX_TOOL_ROWS`) | Delivery log page + `count: 'exact'` | `status`, `date_from`, `date_to` (helper also supports `property_id` / search — **not exposed on tool**) | `total`, `unsent_count` from SQL | **Totals yes**; missing `truncated` flag; filters incomplete | Expose property (and optionally job) filters already in `parseDeliveryLogQuery`. Return `total_count`, `truncated` (`total_count > rows.length`), keep SQL `unsent_count`. |
| 5 | `get_dashboard_summary` | Pending sample **8**; issue jobs **8** (`DASHBOARD_ISSUE_LIMIT`) | `fetchCompanyCounts` + limited lists | None | `stats` via SQL counts | **Stats yes**; samples truncated without tool-level `truncated` | Keep SQL stats. Add `pending_total` / `issue_jobs_total` (or equivalent) + `truncated` on sample arrays. Do not invent stats from the 8-row lists. |

**Summary:** **4 of 5 tools** use the shared **25-row** list cap (`MAX_TOOL_ROWS`). Dashboard uses a separate **8-row** sample cap. Job tools also have a silent **200-row** fetch ceiling that can falsify in-memory aggregates.

## Análisis UX previo

Mandatory for Gabriel’s review. This ticket does **not** add navigation; it changes how answers behave inside the existing Sheet.

### User and moment / Usuario y momento

- **Who:** Office roles `owner`, `admin`, `operations` with `OPS_AGENT_ENABLED` on — same audience as KAN-202.
- **Moment:** Mid-shift question in **Preguntar a Cadenza** (“How many incomplete visits does @Tech have this week?”). They need a number they can trust, or a clear “partial — narrow the filter” reply.
- **Who it is not for:** Technicians; other companies; anyone with the flag off.

### Job story

When I ask Preguntar a Cadenza for a count or list about jobs, issues, or deliveries, I want the number to match what SQL would return for my company under the same filters, and if the assistant only shows a sample I want it to say so and ask me to narrow the question — so I never act on a silently incomplete answer.

### Flow / Flujo (chat)

1. User opens **Ask Cadenza** / **Preguntar a Cadenza** (header button or Cmd/Ctrl-K) — unchanged.
2. User asks a question (optionally with `@` mentions from KAN-217).
3. Chat route runs tools with the user JWT; tools apply filters server-side and return `total_count` + optional sample rows + `truncated`.
4. **If not truncated:** assistant states the full count (and may list up to 25 examples).
5. **If truncated:** assistant states the accurate total, shows that the list is a partial sample, and asks the user to narrow (technician, dates, status, pool, visit type).
6. User narrows in a follow-up; tools re-run with tighter filters until `truncated` is false or the user stops.

### Where it lives / Dónde vive

- Inside the existing right-hand ops-agent Sheet only.
- [x] **No new admin-portal menu item.** `Navigation.tsx` unchanged.

### Text wireframe — truncated-result reply

Desktop Sheet (~1280 viewport, panel `sm:max-w-md`):

```
+-- current page ----------------+  +-- Preguntar a Cadenza          [x] --+
|  Jobs / Dashboard (unchanged)  |  |                                      |
|                                |  | You: How many incomplete visits      |
|                                |  | this week?                           |
|                                |  |                                      |
|                                |  | Assistant:                           |
|                                |  | There are **142** incomplete         |
|                                |  | visits from Mon–Fri (company         |
|                                |  | total). Showing the first **25**     |
|                                |  | — this list is partial.              |
|                                |  |                                      |
|                                |  | - Property A — pending — Tech 1      |
|                                |  | - …                                  |
|                                |  |                                      |
|                                |  | Narrow by technician, day,           |
|                                |  | status, or pool so I can list        |
|                                |  | them all accurately.                 |
|                                |  |--------------------------------------|
|                                |  | [ Type a follow-up…        ] [Send]  |
+--------------------------------+  +--------------------------------------+
```

Mobile (~375): same transcript stacked in the full-height Sheet; truncation wording stays above the fold when possible; composer pinned at the bottom.

### Empty / loading / error / truncated states

| State | What the user sees |
|-------|--------------------|
| **Empty (no matches)** | Assistant says nothing matched for those filters (accurate zero). Not an error. |
| **Loading** | Existing pending/streaming assistant row; Send disabled until the turn ends. |
| **Error** | Existing inline error copy; composer stays enabled. Tools return the load-failed message; model must not invent counts. |
| **Truncated (new)** | Accurate `total_count` + clear “partial sample” language + ask to narrow. Never imply the 25 rows are the full set. |
| **Cap reached / disabled** | Unchanged from KAN-202. |

### Copy (en / es) — truncation honesty

Implementation may rely primarily on system-prompt instructions (model answers in the user’s language). Optional UI strings if a future badge is added (out of scope unless needed):

| Key (proposed) | English | Español |
|----------------|---------|---------|
| `opsAgent_truncatedHint` | Showing a partial list. Narrow your question for a complete list. | Mostrando una lista parcial. Acota la pregunta para ver la lista completa. |
| _(prompt, not i18n)_ | Always state `total_count`. If `truncated` is true, say the list is partial and ask to narrow filters. Never present a truncated list as complete. | _(same rule; answer in the user’s language)_ |

## Acceptance criteria

Numbered ACs map to tests in `tasks.md`.

### Accuracy & tools

- **AC-1:** For every list tool, `total_count` equals the number of rows matching the same filters under RLS for the caller’s company, measured against a SQL/`count: 'exact'` (or approved RPC) ground truth — **not** `rows.length` after `capRows`.
- **AC-2:** `by_status` (and any sum/count aggregates) are computed over the full filtered set, never over the ≤25 sample or the ≤200 fetch window alone.
- **AC-3:** When matching rows exceed the sample cap, the tool sets `truncated: true` and still returns the accurate `total_count`.
- **AC-4:** When matching rows ≤ sample cap, `truncated: false` and the sample length equals `total_count`.
- **AC-5:** Server-side filters supported on job/visit tools: technician (`technician_id` or verified mention id), date range (where applicable), visit type (`visit_kind_id` / slug), property/pool (`property_id`), status (include list or exclude list as appropriate). All queries keep `company_id` equality and use the user-scoped client.
- **AC-6:** `get_report_deliveries` exposes property filter already supported by the delivery-log helper; returns `truncated` consistently with `total_count`.
- **AC-7:** `get_dashboard_summary` stats remain SQL company counts; sample arrays carry totals/`truncated` so the model cannot treat 8 rows as “all pending today.”
- **AC-8:** System prompt (`buildOpsAgentInstructions`) requires: use tools for facts; if `truncated` then state partial + ask to narrow; never invent counts; never claim a write occurred.
- **AC-9:** No service-role client on the ops-agent path; no new write tools; cross-company isolation preserved (unit + eval on two QA tenants).
- **AC-10:** Token/cost: default sample cap remains **25** (dashboard samples may stay 8); docs note that raising the cap increases Gateway tokens against the monthly company cap — recommendation is keep 25 and push filter narrowing.

### UX

- **AC-UX-1:** Chat flow for truncated answers matches the Análisis UX previo (total + partial + ask to narrow).
- **AC-UX-2:** Feature lives only in the existing Preguntar a Cadenza Sheet; no new menu item.
- **AC-UX-3:** Text wireframe of truncated reply reviewed (1280 / 375).
- **AC-UX-4:** Empty / loading / error / truncated states defined as above.
- **AC-UX-5:** User-facing language en/es (prompt-driven and/or `messages/{en,es}.json` keys if UI hint ships).

### Tests & evals

- **AC-T-1:** Unit tests per tool covering filters, `total_count`, `truncated`, and aggregate accuracy with fixtures >25 and >200 where relevant.
- **AC-T-2:** Eval suite compares assistant (or tool) numeric answers to SQL ground truth on QA seed data only; fails if the agent states a complete count that disagrees with SQL.
- **AC-T-3:** Existing KAN-202/217 access, cap, and read-only guarantees remain green.

## Open questions (each with recommendation)

| # | Question | Recommendation | Decision (Gabriel Dec 15 2026) |
|---|----------|----------------|--------------------------------|
| OQ-1 | Keep `MAX_TOOL_ROWS = 25` or raise it for “more complete” lists? | **Keep 25.** | **Accepted** — keep 25. |
| OQ-2 | Need a Postgres RPC/view for `by_status`? | **Prefer no migration:** per-status `count: 'exact'`. | **Accepted** — query-builder only; RPC SQL stays in `plan.md` unused. |
| OQ-3 | Should `get_todays_jobs` accept an arbitrary date, or stay “today only”? | **Stay today-only**. | **Accepted**. |
| OQ-4 | How should `@mention` map to technician filter? | Verified mention `user_id` + explicit `technician_id`. | **Accepted** — tool accepts `technician_id`; mention wiring remains KAN-217. |
| OQ-5 | Eval harness: vendor product vs in-repo Jest? | **In-repo Jest**. | **Accepted** — `accuracy.test.ts`. |
| OQ-6 | UI badge for “partial results” vs prompt-only? | **Prompt-only in v1**. | **Accepted**. |
| OQ-7 | Extend `fetchJobsInRange` publicly for Jobs API too, or ops-agent-only wrapper? | **Extend shared `JobListFilters`**. | **Accepted**. |

## Rollback (product)

After implementation (not this docs branch): revert the PR; no schema rollback if no migration shipped. If an approved RPC was applied, run the rollback SQL in `plan.md`.


## As built

Shipped in PR https://github.com/AGASocial/caicos-pool-service/pull/147 (squash `5489d05`); released to main via https://github.com/AGASocial/caicos-pool-service/pull/150 (merge `4e084bf`).

- Exact counts via `countJobsInRange` / `countJobsByStatus` (query-builder `count: 'exact'`); sample cap 25 with `truncated`.
- Prompt honesty for partial lists; filters on technician/property/visit kind/status.
- Accuracy tests in `ops-agent/__tests__/accuracy.test.ts`.
- **No migration.** Optional RPC SQL remains in `specs/KAN-291-agent-accurate-queries/plan.md`.
- OpenSpec archived → `openspec/specs/ops-agent-queries`.
- Video: none (change not large enough).
