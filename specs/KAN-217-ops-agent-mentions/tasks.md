# KAN-217 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-217

## Docs (this branch)

- [x] Spec drafted (`spec.md`, including Análisis UX previo, AC-UX-1..5, proposed migration, KAN-216 consume contract, open questions)
- [x] Technical plan (`plan.md`)
- [x] Decision log (`decisions.md`)
- [x] Tasks linked to Jira (`tasks.md`)
- [x] Spec approved by Gabriel (via Cadenza, 30 Nov 2026, 4:08 PM CT) — all eight recommendations accepted

## Implementation (after approval)

- [x] Migration written under `supabase/migrations/` with a rollback file; applied to the shared DB after approval
- [x] `GET /api/ops-agent/mentions` (access gate, RLS + explicit `company_id`, search, limit, no secrets in logs)
- [x] Chat route: validate `mentions`, inject context, persist validated array, keep Phase A read-only
- [x] Composer combobox + chips + keyboard / ARIA
- [x] Transcript + `OpsAgentMarkdown` chip rendering (`user:` is not a href)
- [x] en/es copy keys; placeholder update; title stays Preguntar a Cadenza / Ask Cadenza
- [x] Unit tests mapped to AC-1..11 and AC-UX-1..5
- [x] E2E local against Development, QA tenants only, including cross-company isolation; MP4 on `e2e-media` embedded in the product-code PR
- [x] PR to `develop`, then release to `main`; Vercel READY; smoke `/login`, `/api/billing/plans`, mentions 401 / flag-off 403
- [x] As-built section + PR/Jira links updated
- [x] Status → Built; Jira → Done
