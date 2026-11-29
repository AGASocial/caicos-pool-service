# KAN-216 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-216 |
| **Status** | Draft — waiting for Gabriel's approval |

## Approach

1. **Do not write application code or apply a migration until Gabriel approves this spec.** Keep the proposed SQL in the SDD (and later in `supabase/migrations/` plus a rollback file) unapplied until then.
2. Land after KAN-202 (Sheet, flags, cap, Gateway, log tables) and consume KAN-215 (shared preview / confirm / result). Rebase onto `develop` once those are available. Follow `.cursor/skills/cadenza-ux` and `web-design-guidelines`.
3. Add the proposals table (after approval) with RLS for office roles and a unique `(company_id, idempotency_key)`. Backup / rollback ready first, per standing rules. Prod and develop share one database; no migration from CI.
4. Implement propose tools as pure preview + proposal insert. They call the same user-scoped helpers as the existing APIs. They never update jobs, routes, issues, or prices.
5. Implement `POST /api/ops-agent/actions/confirm` (and cancel / undo) that short-circuit on auth, role, `OPS_AGENT_ACTIONS_ENABLED`, allow-list, expiry, and preview token **before** any write. Confirm does not call the model.
6. Render the KAN-215 action card inside the existing Phase A Sheet. No `Navigation.tsx` changes. Update the Phase A empty-state copy only when actions are enabled.
7. Unit tests mapped to ACs, then local E2E on Development with QA tenants, both flags enabled only for that run, video on `e2e-media`.

## Components

| Area | Change |
|------|--------|
| DB / migrations | Proposed `cadenza_ops_agent_proposals` + RLS + unique idempotency key + rollback SQL. **Not applied until the spec is approved.** No change to the Phase A cap column. |
| API | Propose tools on `POST /api/ops-agent/chat` (only when the actions flag is on). New confirm / cancel / undo routes. Wrappers around job technician/date updates, route technician updates, `reviewOpenIssue`, and price-bulk preview/apply. |
| Admin UI | Action card in the existing ops-agent Sheet, using the KAN-215 primitive. en/es copy from the spec. No menu item. |
| Mobile | None |
| Email / external | None. Model traffic only through Vercel AI Gateway + OIDC. No customer notifications. |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Model writes without confirm | No execute tools; confirm is a separate user-clicked API; tests assert a propose-only path writes nothing operational |
| Accidental customer emails | Do not expose complete/cancel job; do not call `processCustomerReportForJob`; tests assert no mailer |
| Double apply | Unique idempotency key per company; second confirm returns the first result |
| Stale set applied | Preview token, same idea as KAN-156; 409 and no writes |
| Cross-company leakage | RLS on proposals; user JWT on all writes; E2E with two QA companies |
| Actions enabled in production by this ticket | Do not set production env vars. Default is off. Smoke the disabled path after deploy |
| KAN-215 not ready | Ticket stays blocked; do not fork a second confirm widget |
| Shared DB migration before approval | This docs-only change applies nothing. Implementation waits for Gabriel's OK, a rollback file, and a backup |
| Large diffs in the Sheet | Job/visit cap of 100; price-bulk stays at 5,000 but the card is compact and links to `/properties/price-bulk` |

## Test plan

- Unit: actions flag off (no writes, no Confirm), unauthenticated 401, non-office 403, confirm-required, stale 409, idempotency, bulk cap, isolation of helpers by company_id, no service role, no execute tool, no mailer, undo for reassign, omitted undo for price-bulk, audit inserts.
- E2E (local Development, QA tenants only, `OPS_AGENT_ENABLED` and `OPS_AGENT_ACTIONS_ENABLED` only in the local webServer env): office user proposes and confirms a visit reassignment; a technician cannot confirm; company A cannot see company B; closing the Sheet or pressing Enter in the composer does not apply; MP4 with `PLAYWRIGHT_VIDEO=on`. Never point E2E at production.
- Manual / ops: after production deploy (flags still off): `GET /login` 200, `GET /api/billing/plans` 200, confirm route disabled / 401 without auth.

## Rollout

1. After approval: apply the migration (backup / rollback first), implement on a feature branch, PR to `develop`, then release to `main`. **Do not flip production env vars.**
2. Confirm Vercel production deploy READY and run the smoke checks above.
3. Fill As built, move KAN-216 to Done.
4. Tell Cadenza when it reaches production, including the env vars Gabriel must set to turn actions on.

**Env vars for Gabriel to enable later (he pastes them in Vercel Production; this ticket must not set them):**

| Variable | Value | Required? |
|----------|-------|-----------|
| `OPS_AGENT_ENABLED` | `true` (or `1` / `yes`) | Yes, Phase A must be on first. |
| `OPS_AGENT_ACTIONS_ENABLED` | `true` (or `1` / `yes`) | Yes, to turn confirms on. Leave unset to keep actions off. |
| `OPS_AGENT_ACTIONS_ALLOWLIST` | Optional comma-separated action ids (`reassign_visits,reschedule_job,assign_route,resolve_incidencia,bulk_price_change`) | No. Unset means all five, once the master actions flag is on. |

OIDC and `OPS_AGENT_MODEL` stay as in KAN-202. No new provider keys. Local only (never production): both flags true, and optionally `OPS_AGENT_FAKE_PROVIDER=1` for E2E.
