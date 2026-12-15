# KAN-291 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-291

## Docs (this branch)

- [x] Spec drafted (`spec.md`, including Análisis UX previo, AC-UX-1..5, tool inventory, open questions with recommendations)
- [x] Technical plan (`plan.md`) — prefer query-builder; optional RPC + rollback marked **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)**
- [x] Decision log (`decisions.md`)
- [x] Tasks linked to ACs (`tasks.md`)
- [x] OpenSpec change `openspec/changes/kan-291-agent-accurate-queries/`
- [ ] Spec approved by Gabriel

## Implementation (after Gabriel approval — not this branch)

### Helpers & tools

- [ ] Extend `fetchJobsInRange` / `JobListFilters` with technician, property, visit kind, status filters + exact count path (**AC-5**, **AC-1**)
- [ ] Refactor `get_todays_jobs` — SQL totals/`by_status`, sample ≤25, `truncated` (**AC-1**, **AC-2**, **AC-3**, **AC-4**)
- [ ] Refactor `get_incomplete_visits` — same contract + date range (**AC-1**–**AC-5**)
- [ ] Refactor `get_open_issues` — accurate `total_count`, filters, `truncated` (**AC-1**, **AC-3**, **AC-5**)
- [ ] Refactor `get_report_deliveries` — expose property filter; `truncated` (**AC-6**)
- [ ] Refactor `get_dashboard_summary` — sample totals/`truncated`; keep SQL stats (**AC-7**)
- [ ] Update `buildOpsAgentInstructions` truncation honesty (**AC-8**, **AC-UX-1**, **AC-UX-5**)
- [ ] Optional en/es keys only if UI hint ships (**AC-UX-5**, OQ-6)

### Security

- [ ] Confirm no `supabaseAdmin` on ops-agent path; company isolation (**AC-9**)
- [ ] If RPC required: write migration + rollback; **stop for Gabriel OK** before apply (`plan.md`)

### Tests (map to ACs)

| Test | Covers |
|------|--------|
| Unit: each tool `total_count` vs fixture ground truth with >25 and >200 rows | AC-1, AC-2, AC-3, AC-4, AC-T-1 |
| Unit: filters (technician, dates, visit kind, property, status) change counts | AC-5 |
| Unit: deliveries `truncated` + property filter | AC-6 |
| Unit: dashboard stats ≠ sample length; truncated flags | AC-7 |
| Unit: prompt contains truncation contract | AC-8 |
| Unit: no service role / no writes | AC-9 |
| Eval: agent/tool answers vs SQL on QA seed (QA tenants only) | AC-T-2 |
| Regression: existing ops-agent chat/tools/mentions tests | AC-T-3 |

- [ ] Implement unit tests above
- [ ] Implement eval harness + QA-seed scenarios (no customer data)
- [ ] Document token/cost note in PR / As-built (**AC-10**)

### UX / nav

- [ ] Confirm no `Navigation.tsx` / menu changes (**AC-UX-2**)
- [ ] Screenshots optional for truncated transcript at 1280 and 375 if UI copy ships; otherwise eval transcript fixtures suffice (**AC-UX-3**, **AC-UX-4**)

### Rollout

- [ ] PR → `develop` → `main`; Vercel READY; smoke `/login`, `/api/billing/plans`, ops-agent 401 / flag-off
- [ ] Do not change production env vars from this ticket
- [ ] As-built + Jira Done after merge

## Gabriel-owned (if RPC path chosen)

- [ ] Approve shared-DB migration/RPC text in `plan.md`
- [ ] Approve apply window on shared Supabase
