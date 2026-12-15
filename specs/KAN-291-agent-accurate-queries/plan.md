# KAN-291 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-291 |
| **Status** | Spec only — awaiting Gabriel approval |

## Approach

Docs first. After Gabriel approves:

1. Extend `JobListFilters` / `fetchJobsInRange` (`admin-portal/src/lib/jobs-list.ts`) with optional `technicianId`, `propertyId`, `visitKindId` (or slug), `statuses` / refined `excludeStatuses`, and a way to obtain **exact counts** without relying on `data.length` after `limit`. Prefer Supabase `.select(..., { count: 'exact' })` with `head: true` for totals and a separate limited select for samples.
2. Refactor each tool in `admin-portal/src/lib/ops-agent/tools.ts` to:
   - apply filters in the query (not after `capRows`);
   - return `{ total_count, truncated, …rows, aggregates? }`;
   - stop computing `by_status` / totals solely from a ≤200 fetch.
3. Update `buildOpsAgentInstructions` in `prompt.ts` with the truncation honesty contract (AC-8).
4. Align `get_report_deliveries` / `get_open_issues` / `get_dashboard_summary` with the same contract (expose missing filters; flag truncated samples).
5. Expand unit tests; add evals vs SQL ground truth on QA seed only.
6. **Do not** apply migrations unless OQ-2 forces an RPC after measurement — then wait for Gabriel.

Chat route (`admin-portal/src/app/api/ops-agent/chat/route.ts`) stays on Vercel AI Gateway + OIDC; no new provider keys.

## Components

| Area | Change |
|------|--------|
| DB / migrations | **Prefer none.** Optional RPC/view only if query-builder aggregates are insufficient — see section below. |
| API / tools | `tools.ts`, helpers, `prompt.ts`. Chat route wiring unchanged aside from tool/prompt behavior. |
| Admin UI | No Sheet chrome change required for v1 (prompt-only honesty). No `Navigation.tsx` change. Optional copy keys later. |
| Mobile | None |
| Email / external | None. Model traffic remains Gateway + OIDC. |

## Prefer query-builder (no migration)

Recommended path for job/visit counts:

```text
1) COUNT query: same filters, select id with { count: 'exact', head: true }
2) Optional: one COUNT per status (or filtered count) for by_status
3) SELECT sample: same filters, order stable, .limit(MAX_TOOL_ROWS)
4) truncated = total_count > sample.length
```

Delivery log already uses `count: 'exact'` in `fetchDeliveryLogPage` — expose `truncated` and property filter on the tool.

Dashboard `stats` already use SQL counts in `fetchCompanyCounts` — add totals for truncated sample lists.

## Optional RPC (only if needed)

> **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**  
> Prod and develop share one database. Do **not** apply from this docs branch. Backup / rollback first if ever applied.

### Proposed (illustrative) — jobs status breakdown

Use only if per-status head counts are too chatty or slow.

```sql
-- OPTIONAL — DO NOT APPLY WITHOUT GABRIEL OK
-- SECURITY INVOKER so RLS on cadenza_service_jobs still applies.
create or replace function cadenza_ops_agent_job_status_counts(
  p_company_id uuid,
  p_date_from date,
  p_date_to date,
  p_technician_id uuid default null,
  p_property_id uuid default null,
  p_visit_kind_id uuid default null,
  p_statuses text[] default null
)
returns table(status text, n bigint)
language sql
stable
security invoker
set search_path = public
as $$
  select j.status::text, count(*)::bigint
  from cadenza_service_jobs j
  where j.company_id = p_company_id
    and j.scheduled_date >= p_date_from
    and j.scheduled_date <= p_date_to
    and (p_technician_id is null or j.technician_id = p_technician_id)
    and (p_property_id is null or j.property_id = p_property_id)
    and (p_visit_kind_id is null or j.visit_kind_id = p_visit_kind_id)
    and (p_statuses is null or j.status = any (p_statuses))
  group by j.status;
$$;

revoke all on function cadenza_ops_agent_job_status_counts from public;
grant execute on function cadenza_ops_agent_job_status_counts to authenticated;
```

### RLS / security notes

- Prefer **`SECURITY INVOKER`** so existing RLS on `cadenza_service_jobs` remains authoritative.
- Always pass `p_company_id` equal to the caller’s company (defense in depth); never trust client-supplied company ids from the model.
- Do **not** use `SECURITY DEFINER` unless Gabriel explicitly approves a tighter design with `get_my_company_id()` guards inside the function.
- No service-role calls from ops-agent tools.

### Rollback SQL (if applied)

```sql
-- REQUIERE APROBACIÓN DE GABRIEL (BD compartida)
drop function if exists cadenza_ops_agent_job_status_counts(uuid, date, date, uuid, uuid, uuid, text[]);
```

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Silent under-count still ships | AC-1/2 unit tests with fixtures >25 and >200; evals vs SQL |
| Token spike from larger payloads | Keep sample cap 25; honesty pushes narrowing (OQ-1) |
| Cross-company leak via new filters | User JWT + RLS + explicit `company_id`; forged technician/property ids return empty, not other tenants |
| RPC on shared DB without approval | Spec forbids apply; mark REQUIERE APROBACIÓN |
| Prompt ignored; model still claims completeness | Evals assert truncated answers contain partial language; unit-test prompt string contains contract |
| Helper changes break Jobs API | Shared filter extensions stay backward compatible; Jobs route tests stay green |

## Test plan

- Unit: each tool — filters, `total_count`, `truncated`, aggregates; no `supabaseAdmin`; company isolation.
- Eval: scripted questions on QA seed; compare numeric claims to SQL; two QA companies.
- Regression: chat access/cap/fake provider tests; mentions path unchanged.
- Manual after implement deploy: smoke `/login`, `/api/billing/plans`, ops-agent 401/flag-off; do not enable new production flags from this ticket.

## Token / cost considerations

- Each tool result is serialized into the model context. 25 slim rows ≈ current cost; 100+ rows would multiply tokens and pressure `ops_agent_monthly_cap_usd`.
- Accurate **counts** are cheap (head count / small aggregate payload). Accurate **full lists** are expensive — product answer is filter narrowing, not unbounded dumps.
- Gateway pricing remains estimated in `gateway.ts`; invoice is source of truth.

## Rollout

1. Spec approval by Gabriel.
2. Implementation PR → `develop` → `main` as usual.
3. No new env vars required.
4. If RPC approved later: migration + rollback in repo, apply with Gabriel’s OK, then As-built.
