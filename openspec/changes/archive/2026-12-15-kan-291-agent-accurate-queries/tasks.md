# Tasks: KAN-291 — Accurate ops-agent queries

> Spec-only branch. Implementation tasks start after Gabriel approves.

## 1. Spec gate

- [x] 1.1 Historical specs in `specs/KAN-291-agent-accurate-queries/`
- [x] 1.2 OpenSpec change artifacts (proposal, design, specs, tasks)
- [ ] 1.3 Gabriel approves proposal (accuracy bar: agent output must be accurate)

## 2. Query helpers (no migration preferred)

- [ ] 2.1 Extend `JobListFilters` / `fetchJobsInRange` with technician, property, visit kind, status filters and exact-count path
- [ ] 2.2 Keep Jobs API compatibility (additive optional fields)
- [ ] 2.3 If query-builder cannot deliver `by_status` accurately/fast enough, draft INVOKER RPC + rollback in migration files and **stop for Gabriel shared-DB approval** before apply

## 3. Tools & prompt

- [ ] 3.1 Refactor `get_todays_jobs` — SQL aggregates, filters, `total_count`, `truncated`
- [ ] 3.2 Refactor `get_incomplete_visits` — same contract
- [ ] 3.3 Refactor `get_open_issues` — accurate total, filters, `truncated`
- [ ] 3.4 Refactor `get_report_deliveries` — property filter + `truncated`
- [ ] 3.5 Refactor `get_dashboard_summary` — truncated samples; SQL stats unchanged
- [ ] 3.6 Update `buildOpsAgentInstructions` truncation honesty (en/es via model language)
- [ ] 3.7 Wire verified mentions to technician filter when present
- [ ] 3.8 Confirm no service-role usage; no write tools; no `Navigation.tsx` changes

## 4. Tests mapped to requirements

- [ ] 4.1 Unit: totals/aggregates with fixtures >25 and >200 (total_count, truncated, by_status)
- [ ] 4.2 Unit: server-side filters (technician, dates, visit kind, property, status)
- [ ] 4.3 Unit: deliveries + dashboard truncation contract
- [ ] 4.4 Unit: prompt contains honesty rules; load-failure does not invent counts
- [ ] 4.5 Unit: cross-company isolation / forged ids
- [ ] 4.6 Evals vs SQL ground truth on QA seed (QA tenants only)
- [ ] 4.7 Regression: existing ops-agent chat, cap, mentions tests
- [ ] 4.8 Note token/cost impact (keep sample cap 25) in PR description

## 5. UX verification

- [ ] 5.1 Manual or fixture transcript: truncated reply shows total + partial + ask to narrow
- [ ] 5.2 Confirm Sheet-only entry; screenshots at 1280/375 only if UI hint copy ships

## 6. Rollout

- [ ] 6.1 PR to `develop`, then `main`; Vercel READY
- [ ] 6.2 Smoke `/login`, `/api/billing/plans`, ops-agent 401 / flag-off
- [ ] 6.3 No production env changes from this ticket
- [ ] 6.4 As-built + archive OpenSpec after merge; Jira Done

## Gabriel-owned (conditional)

- [ ] G.1 Approve optional RPC/migration text if required
- [ ] G.2 Approve apply on shared Supabase
