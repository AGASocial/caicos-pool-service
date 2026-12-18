# Design: KAN-293 error monitoring + incident banner

Jira: https://agasocial.atlassian.net/browse/KAN-293

> Privacy: no customer data. Secrets: variable **names** only. Shared-DB SQL requires Gabriel approval before run.

## UX analysis

- **User / moment:** Gabriel on alert; office users and technicians during an incident.
- **Job story:** When production fails, I want alerts + a no-deploy bilingual banner so the team knows what is going on while we fix.
- **Flow:** Alert → assess → activate banner (CLI) → fix/revert → verify health/login/billing plans → deactivate → short post-mortem. No customer emails without Gabriel OK.
- **Navigation:** Global banner only — **no new menu item**. Activation via CLI/runbook (ADR-004).
- **Wireframe:** See `specs/KAN-293-error-monitoring/spec.md` (admin 1280/375, mobile, error screens).
- **States:** Banner off / loading / active / fetch-fail silent; error boundary with retry + error id; health 200/503 for monitors only.
- **Copy en/es:** `systemStatus.*` and `errorBoundary.*` keys in SDD.
- **a11y:** `role=status|alert`, AA contrast, labeled dismiss, focus-visible, `prefers-reduced-motion` (web-design-guidelines mindset).

## Open questions — recommendations

See full list in SDD. Highlights:

1. One Sentry org / two projects → **yes**.
2. Storage → **`cadenza_system_status` table** (not Global Config / not repo JSON).
3. Activation → **CLI + service role**; optional hidden route later.
4. Spike → ≥20 same issue/1h or ≥50 total/10m (tune after baseline).
5. Tracing → **0** in prod v1.
6. Uptime → **UptimeRobot free** on `/api/health`.
7. Banner poll → **60s** + on focus.
8. Write-block maintenance → **phase 2**.
9. PayU webhook in logger v1 → **yes**.

## ADR summary

See `specs/KAN-293-error-monitoring/decisions.md` (ADR-001…009). Free-tier sources verified **16 Mar 2026**: Sentry pricing, Vercel Global Config limits, UptimeRobot pricing.

## Technical approach

1. **Sentry:** `@sentry/nextjs` + `@sentry/react-native`; source maps on Vercel/EAS; release=SHA; scrubber; logger on critical paths only.
2. **Boundaries:** Next `global-error` / `error.tsx`; RN root ErrorBoundary.
3. **Banner:** table + RLS public SELECT active; write via script; UI in layouts.
4. **Health:** `GET /api/health` DB ping; external free monitor.
5. **Runbook:** `docs/runbooks/incident-response.md`.

Full SQL + rollback in `specs/KAN-293-error-monitoring/plan.md` under **REQUIERE APROBACIÓN DE GABRIEL**.

## Rollback

- Revert implementation PR; remove Sentry env vars (Gabriel).
- If table applied: `DROP POLICY` + `DROP TABLE` from plan rollback.
- Disable UptimeRobot monitor.

## web-design-guidelines

Banner and error UIs: semantic roles, AA contrast, button dismiss, no modal trap, long-message wrapping, reduced motion. Run the skill against UI files before any UI PR.

## Archive

- PR: https://github.com/AGASocial/caicos-pool-service/pull/154
- Release: https://github.com/AGASocial/caicos-pool-service/pull/156
- Jira: https://agasocial.atlassian.net/browse/KAN-293
- Differed from plan: `cadenza_system_status` was applied on the shared DB before release; Sentry DSN and alert dashboards remain unset until Gabriel configures them. Monitoring stays no-op without DSN.
