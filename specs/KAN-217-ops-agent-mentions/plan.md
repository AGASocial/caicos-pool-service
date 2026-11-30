# KAN-217 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-217 |
| **Status** | Draft — waiting for Gabriel's approval. **No application code and no migration applied until then.** |

## Approach

Docs first. After Gabriel approves this spec:

1. Land the proposed additive column `cadenza_ops_agent_messages.mentions` (with rollback SQL) on the shared database only after approval, as a separate implementation step — not in this docs branch.
2. Add `GET /api/ops-agent/mentions` next to the existing chat/status routes, reusing `resolveOpsAgentAccess()`. Query `cadenza_profiles` with the caller's JWT, an explicit `company_id` filter, `ilike` on `full_name`, active-first sort, and a small limit. Never use the service role.
3. Extend `POST /api/ops-agent/chat` to accept and validate `mentions`, persist the validated array, and inject a verified-mentions block into `buildOpsAgentInstructions` (or a per-turn prefix) so the model sees `user_id`s. Keep Phase A read-only: no new write tools.
4. In the Sheet composer (`OpsAgentAssistant`), add an inline mention combobox (not the KAN-214 Command dialog). Parse `@` triggers, debounce search, insert chips, and map keyboard as specified. Reuse the existing `Avatar` primitive and initials fallback.
5. Share a small mention-token parser / `MentionChip` between the composer, the user bubble, and `OpsAgentMarkdown` so `user:<uuid>` is never passed to `sanitizeHref` as a navigable URL.
6. Tests mapped to each AC; local E2E against Development, QA tenants only, with an MP4 on `e2e-media` in the later product-code PR. Then PR to `develop` and release to `main` as usual.

Do not wait on KAN-214 or KAN-216 to ship mentions: the combobox can be built with current Sheet / Avatar primitives. When the component kit lands, restyle if needed. KAN-216 consumes the contract; it does not block this ticket.

## Components

| Area | Change |
|------|--------|
| DB / migrations | **Proposed only:** nullable `mentions jsonb` on `cadenza_ops_agent_messages`. No new table, view, or RPC. Rollback drops the column. **Not applied in this docs work.** |
| API | `GET /api/ops-agent/mentions?q=`. Chat body + validation + log column. Same access gate as chat. |
| Admin UI | Mention combobox in `OpsAgentAssistant` composer; chips in composer and transcript; parser hook in `OpsAgentMarkdown`. Copy keys in `messages/en.json` and `es.json`. No `Navigation.tsx` change. |
| Mobile | No technician-app work. The admin Sheet at 375 px is in scope. |
| Email / external | None. Mentions must not notify. AI still goes only through the Vercel AI Gateway with OIDC. |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Cross-company leak through the typeahead or a pasted token | RLS already scopes `cadenza_profiles` to `get_my_company_id()`. Also filter `company_id` in the API and re-validate every id on chat POST. E2E isolation with two QA tenants. |
| Enter-to-send steals the mention selection, or Escape closes the Sheet | While the list is open, Enter/Tab select; first Escape closes the list only. Component tests for this interaction. |
| `user:` links bypass the safe Markdown renderer | Do not allow that scheme in `sanitizeHref`. Parse tokens to chips first. Unit tests keep job-detail internal links working. |
| Ambiguous names still reach KAN-216 tools | Only selected chips become `user_id`s. Document the consume contract; Phase B still asks when no mention is present. |
| Accidental notification or customer email | Out of scope; AC-9 forbids calling notification helpers. No new email flags. |
| `/api/team` entitlement mismatch | Dedicated mentions endpoint with the ops-agent gate, not `team.view`. |

## Test plan

- Unit: access codes (401 / 403 / flag off); company filter; forged ids dropped; bare `@Name` is not a mention; inactive sort/label; duplicate names keep distinct ids; Markdown sanitizer + chip parser; keyboard handlers; no notification imports.
- E2E (local, Development, QA tenants only): open Sheet, type `@`, select a teammate, see the chip, send, chip remains in the transcript; isolation across companies; 375 px listbox placement; keyboard path. MP4 on `e2e-media`, embedded in the later product-code PR.
- Manual / ops: after deploy, smoke `/login` 200, `/api/billing/plans` 200, `/api/ops-agent/mentions` 401 without auth, and 403 with the flag off. Do not turn flags on in Production from this ticket.

## Rollout

- No new env var and no new feature flag (recommendation). Mentions appear for office roles when `OPS_AGENT_ENABLED` is already on.
- Migration (after approval) is additive and backward compatible: existing message rows have `mentions` null.
- Implementation PR goes to `develop`, then a merge commit to `main`, with Vercel READY and the usual smoke tests.
- This docs branch is **not** opened as a PR and is **not** merged until product work is approved (or a later docs-only PR is explicitly requested).
