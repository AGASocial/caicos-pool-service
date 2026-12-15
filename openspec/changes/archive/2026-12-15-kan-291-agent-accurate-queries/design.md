# Design: KAN-291 — Accurate ops-agent queries

Jira: https://agasocial.atlassian.net/browse/KAN-291  
Historical: `specs/KAN-291-agent-accurate-queries/`

> Gabriel approves before implementation. Prefer **no migration**. Optional RPC is documented only under **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**.

## UX analysis

### User and moment

Office roles (`owner`, `admin`, `operations`) already use **Ask Cadenza** / **Preguntar a Cadenza** (header + Cmd/Ctrl-K Sheet from KAN-202). They ask for counts/lists mid-shift and must trust the number.

### Job story

When I ask the assistant for operational counts or lists, I want totals that match SQL for my company and filters, and if only a sample is shown I want an explicit partial warning plus a prompt to narrow — so I never treat a truncated slice as complete.

### Flow

1. Open existing Sheet (no new menu item).
2. Ask a question (optional `@` mention → verified `user_id`).
3. Tools filter server-side; return `total_count`, sample rows (≤25), `truncated`, SQL aggregates.
4. If truncated: assistant states total, marks list partial, asks to narrow (technician, dates, status, pool, visit type).
5. Follow-up re-runs tools with tighter filters.

### Navigation

Inside the existing ops-agent Sheet only. **No new admin-portal menu items.** `Navigation.tsx` unchanged.

### Text wireframe (truncated reply)

```
You: How many incomplete visits this week?

Assistant:
There are **142** incomplete visits (Mon–Fri).
Showing the first **25** — this list is partial.
- …
Narrow by technician, day, status, or pool for a complete list.
```

### Empty / loading / error / success

| State | Behavior |
|-------|----------|
| Empty | Accurate zero; not an error |
| Loading | Existing streaming row; Send disabled |
| Error | Existing error copy; no invented counts |
| Truncated success | Accurate total + partial disclosure + ask to narrow |
| Full success | total equals listed rows; `truncated: false` |

### Copy (en / es)

| Key / surface | English | Español |
|---------------|---------|---------|
| System prompt rule | Always state total_count. If truncated, say the list is partial and ask to narrow. Never present a truncated list as complete. | _(model answers in the user’s language)_ |
| `opsAgent_truncatedHint` (optional UI) | Showing a partial list. Narrow your question for a complete list. | Mostrando una lista parcial. Acota la pregunta para ver la lista completa. |

## Decisions (ADR-style)

### ADR-001: SQL aggregates + honesty over larger slices

**Context:** In-memory counts over ≤200 fetches / ≤25 samples can be wrong.  
**Options:** (1) Raise caps (2) SQL totals + `truncated` + prompt (3) Refuse counts.  
**Decision:** (2).  
**Consequences:** Truthful totals; controlled tokens; evals must catch prompt drift.

### ADR-002: Query-builder first; RPC only with Gabriel OK

**Context:** Shared DB.  
**Options:** (1) DEFINER RPC now (2) `count: 'exact'` / multi-count without migration; optional INVOKER RPC documented (3) Materialized views.  
**Decision:** (2). See optional SQL in historical `plan.md` marked **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**.  
**Consequences:** Can ship accuracy without schema change; RPC reserved for measured pain.

### ADR-003: Additive server-side filters; mentions → technician

**Context:** Users filter by person/date/pool/status/visit type.  
**Decision:** Extend `JobListFilters` / tool inputs; map KAN-217 verified mention ids to `technician_id`.  
**Consequences:** Shared with Jobs list helpers; forged ids fail closed.

### ADR-004: Uniform truncation contract

**Decision:** Every list/sample tool returns `total_count` + `truncated`; `prompt.ts` mandates disclosure.  
**Consequences:** Deliveries + dashboard samples join the same contract.

### ADR-005: No menu item

**Decision:** Sheet-only entry (KAN-202 placement).  
**Consequences:** No IA scope in this ticket.

### ADR-006: In-repo QA-seed evals

**Decision:** Jest/tsx evals vs SQL ground truth on QA tenants only.  
**Consequences:** No customer data; no new eval SaaS.

## Tool inventory (design summary)

| Tool | Cap today | Aggregates today | Proposed |
|------|-----------|------------------|----------|
| `get_todays_jobs` | 25 (+ fetch 200) | in-memory | SQL total/`by_status` + filters + truncated |
| `get_incomplete_visits` | 25 (+ fetch 200) | in-memory total | SQL total + filters + truncated |
| `get_open_issues` | 25 | total after load | accurate total + more filters + truncated |
| `get_report_deliveries` | ≤25 | SQL total/unsent | expose property filter + truncated flag |
| `get_dashboard_summary` | samples 8 | SQL stats | keep SQL stats; flag truncated samples |

**4 tools** share `MAX_TOOL_ROWS = 25`. Dashboard uses 8-row samples.

## Code anchors

- `admin-portal/src/lib/ops-agent/tools.ts`
- `admin-portal/src/lib/ops-agent/prompt.ts`
- `admin-portal/src/app/api/ops-agent/chat/route.ts` (Gateway OIDC `streamText`)
- `admin-portal/src/lib/ai/gateway.ts`
- `admin-portal/src/lib/jobs-list.ts`

## Migration / cost

- **Migration:** Prefer none. Optional RPC only after Gabriel approval (shared DB).
- **Monthly cost:** $0 infra; model tokens stay bounded by sample cap + company monthly cap.

## Rollback

- Product: revert implementation PR.
- If approved RPC was applied: run drop-function rollback in historical `plan.md`.

## Open questions — recommendations

1. Raise 25-row cap? → **No** — keep 25; use filters + honesty.  
2. RPC required? → **Not initially** — query-builder first.  
3. `get_todays_jobs` arbitrary dates? → **No** — today only; ranges on incomplete visits.  
4. Mentions as technician filter? → **Yes**, verified ids only.  
5. Eval vendor? → **In-repo** on QA seed.  
6. UI badge? → **Prompt-only v1**.  
7. Shared helper vs agent-only? → **Additive shared `JobListFilters`**.
