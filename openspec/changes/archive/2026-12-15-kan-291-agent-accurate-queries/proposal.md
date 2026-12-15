# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-291  
Epic: [KAN-201](https://agasocial.atlassian.net/browse/KAN-201)  
Related: [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) (ops agent Phase A), [KAN-203](https://agasocial.atlassian.net/browse/KAN-203) (AI Gateway), [KAN-217](https://agasocial.atlassian.net/browse/KAN-217) (mentions)

**Status:** Spec only — Gabriel approves before any implementation. Historical write-up: `specs/KAN-291-agent-accurate-queries/`.

## Why

**Preguntar a Cadenza** answers operational questions from read-only tools in `admin-portal/src/lib/ops-agent/tools.ts`, called by `POST /api/ops-agent/chat` through the Vercel AI Gateway (OIDC). Several tools fetch a capped slice (fetch ≤200, then `MAX_TOOL_ROWS = 25`) and count or summarize in memory. When a company has more matching rows than that slice, the assistant can state incomplete totals as if they were complete. Gabriel’s bar: *lo que muestre el agente tiene que ser accurate*.

## What Changes

- Inventory and harden every ops-agent tool so **counts and sums are computed server-side over the full filtered set** (SQL / Supabase `count: 'exact'` / optional RPC), never by summing a truncated row list.
- Add **server-side filters** (technician, date range, visit type, customer/pool, status) before returning sample rows — still company-scoped via the caller’s JWT + RLS.
- Standardize a **truncation contract**: every list tool returns `total_count` and `truncated`; the system prompt in `prompt.ts` forces the model to say the result is partial and ask the user to narrow filters — never present a slice as complete.
- Prefer **query-builder** changes on existing helpers (`fetchJobsInRange`, open-issues, delivery-log) with **no migration**. If an RPC/view is still required for aggregates, document SQL + rollback + RLS under **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** and do not apply it in this docs work.
- Add **accuracy unit tests** per tool and **evals** that compare agent answers to SQL ground truth on QA seed data (QA tenants only). Document token/cost trade-offs for larger result payloads.
- Keep the existing Sheet UX (header **Ask Cadenza** / **Preguntar a Cadenza**, Cmd/Ctrl-K). **No new admin-portal menu items.**

### Non-goals

- Write / action tools (KAN-216).
- New sidebar or menu entries; changes to `Navigation.tsx`.
- Raising production env vars, flipping `OPS_AGENT_ENABLED`, or touching Vercel / Supabase Dashboard from this ticket.
- Applying any migration or RPC to the shared database before Gabriel’s explicit OK.
- Customer PII in specs, commits, logs, or eval fixtures beyond QA synthetic seed.
- Changing AI Gateway auth (OIDC remains).

### Cost / migration

- **Migration:** Prefer **none**. Optional RPC/view only if query-builder cannot return accurate aggregates; then Gabriel must approve before apply.
- **Monthly cost:** $0 incremental infrastructure. Model cost may rise slightly if tools return richer filter metadata; keeping the 25-row sample cap and forcing narrow filters mitigates token spend against the existing company monthly cap (`OPS_AGENT_MONTHLY_CAP_USD` / `ops_agent_monthly_cap_usd`).

## Capabilities

### New Capabilities

- `ops-agent-queries`: Accurate read-only ops-agent tool results — server-side filters, SQL-side counts/sums, truncation honesty contract, and accuracy tests/evals for Preguntar a Cadenza.

### Modified Capabilities

- _(none — no existing OpenSpec capability covers ops-agent tools)_

## Impact

- `admin-portal/src/lib/ops-agent/tools.ts` — tool inputs, result shape (`total_count`, `truncated`), aggregation path.
- `admin-portal/src/lib/ops-agent/prompt.ts` — truncation honesty instructions (en/es behavior via model language).
- `admin-portal/src/app/api/ops-agent/chat/route.ts` — unchanged auth/Gateway path; tools/prompt only.
- Shared helpers: `admin-portal/src/lib/jobs-list.ts`, open-issues / delivery-log fetch as needed.
- Tests under `admin-portal/src/lib/ops-agent/__tests__/`, plus a small eval harness on QA seed.
- Optional: `supabase/migrations/` **only after Gabriel approval** if an RPC/view is required.
