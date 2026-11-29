# KAN-202 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-202 |
| **Status** | Approved |

## Hold

Do not implement the UI or API further until Gabriel approves the Análisis UX previo in `spec.md`.

## Approach

1. Write the additive migration and rollback; apply via Supabase MCP `apply_migration` after a rollback file is in the repo. Prod and develop share one database; take a backup/rollback first.
2. Add a small Gateway helper (`admin-portal/src/lib/ai/gateway.ts`) that resolves a `provider/model` string and estimates token cost. Ops-agent uses this. It does not import Groq. A parallel voice-notes Gateway migration can rebase onto `develop` and reuse it; do not edit that worktree.
3. Implement flag, role gate, cap, and logging as pure/unit-tested modules, then the chat route that short-circuits before any model or tool call.
4. Implement five read-only tools that call the same query helpers as the existing APIs, using the request's `createAuthenticatedRouteClient()` (user JWT + RLS).
5. **After Gabriel approves this spec**, and after rebasing onto `develop` if `.cursor/skills/cadenza-ux` has landed, build the header button + Cmd/Ctrl-K + right-hand Sheet (no sidebar or menu changes). Follow the Análisis UX previo and that skill. Wire the chat with the current AI SDK UI (read `node_modules/ai/docs` and add `@ai-sdk/react` only if the installed `ai` version's docs require it).
6. Unit tests mapped to ACs, then local E2E on Development with QA tenants, flag enabled only for that run, video on `e2e-media`.

## Components

| Area | Change |
|------|--------|
| DB / migrations | `ops_agent_monthly_cap_usd` on `cadenza_companies`; conversations, messages, tool-call log tables; RLS for office roles; rollback SQL |
| API | `POST /api/ops-agent/chat`, optional `GET /api/ops-agent/status`; tools; cap; flag; logging |
| Admin UI | Header button on `Navbar` + Cmd/Ctrl-K + right-hand Sheet. **Do not change `Navigation.tsx` or add a menu item.** en/es copy from the spec. Follow `cadenza-ux` once it is on `develop`. |
| Mobile | None |
| Email / external | None. Model traffic only through Vercel AI Gateway + OIDC |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Accidental writes | No write tools; E2E/unit assert a reassignment prompt changes nothing |
| Flag left on in production by this ticket | Do not set production env vars. Default is off. Smoke the disabled path after deploy |
| Calling the model when disabled or over cap | Short-circuit first; unit tests assert mocked model/tool functions are not invoked |
| Cross-company leakage | RLS on all new tables; tools use the user client; E2E with two QA companies |
| Conflict with the voice-notes Gateway migration | Shared helper is additive and Groq-free; rebase on `develop`; do not touch other worktrees |
| OIDC missing locally | `vercel link` + `vercel env pull --environment=development`; document 12-hour token lifetime |
| Sidebar / nav churn | No nav items. Entry is a header button only |

## Test plan

- Unit: role gating, unauthenticated 401, flag off (no model, no tools), cap reached (clear message, no model), tools use user JWT, no Groq import, zero writes, log inserts.
- E2E (local Development, QA tenants only, `OPS_AGENT_ENABLED` only in the local webServer env): office user opens the header panel and gets a reply; technician does not see the button and gets 403; two companies cannot see each other's data; a reassignment prompt writes nothing. Record MP4 with `PLAYWRIGHT_VIDEO=on`. Never point E2E at production.
- Manual / ops: after production deploy (flag still off): `GET /login` 200, `GET /api/billing/plans` 200, `POST /api/ops-agent/chat` 401 without auth and disabled with the flag off.

## Rollout

1. Merge to `develop`, then release to `main`. Do not wait for approval (standing rule), but **do not flip production env vars**.
2. Confirm Vercel production deploy READY and run the smoke checks above.
3. Fill As built, move KAN-202 to Done.

**Env vars for Gabriel to enable later (he pastes them in Vercel Production; this ticket must not set them):**

| Variable | Value | Required? |
|----------|-------|-----------|
| `OPS_AGENT_ENABLED` | `true` (or `1` / `yes`) | Yes, to turn the chat on. Leave unset to keep it off. |
| `OPS_AGENT_MODEL` | Gateway id, default `anthropic/claude-haiku-5.5` | No |
| `OPS_AGENT_MONTHLY_CAP_USD` | Optional numeric override of the company column default (5) | No |

OIDC: Vercel deployments already receive `VERCEL_OIDC_TOKEN`. The project must have AI Gateway available for the team. No `GROQ_API_KEY`, no `AI_GATEWAY_API_KEY` is required for Vercel-hosted Production if OIDC is working. If Gateway OIDC is not yet enabled on the project, Gabriel enables it in the Vercel dashboard; this ticket does not add provider keys.

Local only (never production): `OPS_AGENT_ENABLED=true` and optionally `OPS_AGENT_FAKE_PROVIDER=1` for E2E.
