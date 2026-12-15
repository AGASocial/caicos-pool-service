# KAN-291 — Decision log

ADR-style entries. Chronological. Spec-only until Gabriel approves.

---

## ADR-001: Accuracy = SQL-side aggregates + truncation honesty (not a bigger slice)

**Status:** Proposed (awaiting Gabriel)

### Context

Tools in `admin-portal/src/lib/ops-agent/tools.ts` use `MAX_TOOL_ROWS = 25` and, for jobs, a fetch `limit: 200`. In-memory `total` / `by_status` can disagree with the true company-filtered set. Gabriel requires accurate agent output.

### Options

1. Raise fetch and sample caps high enough that “almost everyone” fits (e.g. 500/100).
2. Keep small samples; compute counts/sums in SQL; return `total_count` + `truncated`; force the model to disclose partial lists and ask to narrow filters.
3. Always refuse to answer counts and tell users to open Jobs/Reports screens.

### Decision

**Option 2.** Accuracy is a contract on aggregates and disclosure, not on stuffing the context window.

### Consequences

- Positive: truthful totals; controlled token cost; aligns with monthly Gateway cap.
- Negative / follow-ups: prompt must be obeyed (evals); users must learn to narrow filters.

---

## ADR-002: Prefer query-builder; RPC only with Gabriel’s DB approval

**Status:** Proposed (awaiting Gabriel)

### Context

Shared Supabase project serves develop and production. Standing rule: Gabriel approves schema changes on the shared DB.

### Options

1. Ship a `SECURITY DEFINER` RPC immediately for grouped counts.
2. Prefer PostgREST/`count: 'exact'` (and multiple status counts) with no migration; document optional `SECURITY INVOKER` RPC + rollback in `plan.md` marked **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**.
3. Materialized views refreshed by cron.

### Decision

**Option 2.**

### Consequences

- Positive: most of KAN-291 can ship without schema risk.
- Negative / follow-ups: more round-trips for `by_status` until/unless an RPC is approved.

---

## ADR-003: Server-side filters on tools; mentions supply technician id

**Status:** Proposed (awaiting Gabriel)

### Context

Users ask “incomplete visits for @Tech this week.” KAN-217 already verifies mention `user_id`s for the caller’s company. `fetchJobsInRange` today only supports date range + exclude statuses + limit.

### Options

1. Let the model filter the 25-row sample in prose (rejected — inaccurate).
2. Add tool input filters (technician, dates, visit type, property/pool, status) applied in SQL; map verified mentions to `technician_id` when present.
3. New dedicated tools per filter combination.

### Decision

**Option 2.** Extend shared job filters; keep five tool names from KAN-202.

### Consequences

- Positive: one code path; RLS preserved; mentions become useful for read filters before KAN-216 writes.
- Negative / follow-ups: Jobs API consumers of `fetchJobsInRange` must stay compatible (additive optional fields).

---

## ADR-004: Truncation contract is part of the tool JSON + system prompt

**Status:** Proposed (awaiting Gabriel)

### Context

`capRows` already returns `truncated` on some tools, but `get_report_deliveries` / dashboard samples do not share one contract, and `prompt.ts` never instructs the model to treat `truncated` as mandatory disclosure.

### Options

1. UI-only badge without prompt changes.
2. Standardize `total_count` + `truncated` on every list/sample payload; extend `buildOpsAgentInstructions` so truncated results are never presented as complete.
3. Strip sample rows when truncated and only return the count.

### Decision

**Option 2** (allow up to 25 illustrative rows when truncated). Option 3 remains a fallback if evals show the model still overclaims.

### Consequences

- Positive: users still see examples; totals stay honest.
- Negative / follow-ups: eval coverage for wording; optional UI hint (OQ-6) later.

---

## ADR-005: No new admin-portal menu item

**Status:** Proposed (awaiting Gabriel) — consistent with KAN-202 / KAN-217

### Context

Standing rule: no new sidebar/menu items without justification. Accuracy work is behavioral inside Preguntar a Cadenza.

### Options

1. Add a “Query accuracy” settings page.
2. Keep entry as header **Ask Cadenza** / **Preguntar a Cadenza** + Cmd/Ctrl-K only.

### Decision

**Option 2.** `Navigation.tsx` unchanged.

### Consequences

- Positive: no IA debate; matches approved Phase A placement.
- Negative / follow-ups: none for this ticket.

---

## ADR-006: Accuracy evals on QA seed only; in-repo harness

**Status:** Proposed (awaiting Gabriel)

### Context

Need proof that answers match SQL without putting customer data in CI.

### Options

1. Manual spot checks only.
2. In-repo evals (Jest/tsx) against QA tenants / seed, comparing tool or agent numeric claims to SQL ground truth.
3. External paid eval platform.

### Decision

**Option 2.**

### Consequences

- Positive: repeatable; privacy-safe.
- Negative / follow-ups: maintain seed scenarios when schema evolves.
