# Proposal: Monitoreo de errores (Sentry) con alertas y banner de incidente

Jira: https://agasocial.atlassian.net/browse/KAN-293

Related: `docs/DEPLOYMENT-GUIDE.md`; billing/webhooks Stripe; ops-agent logs; Vercel runtime logs.

SDD: `specs/KAN-293-error-monitoring/`.

## Why

Hoy los fallos de admin-portal y technician-app solo aparecen en logs de Vercel (retención corta, sin alertas). No hay Sentry, ni error boundaries amigables, ni forma de avisar a office/técnicos de un incidente sin redeploy. El owner necesita enterarse y sacar un banner de mantenimiento mientras se corrige — con presupuesto **solo free**.

## What Changes

- Integrar **Sentry Developer (free)** en admin-portal (`@sentry/nextjs`) y technician-app (`@sentry/react-native` + Expo/EAS), con scrubbing PII, sampling bajo, source maps y release = git SHA.
- Añadir **error boundaries** (Next `global-error` / `error.tsx`; ErrorBoundary móvil) con mensaje ES/EN, reintentar e ID de error.
- **Alertas email** a Gabriel (new issue, regression, spike, digest semanal); Slack diferido (requiere Team).
- **Banner** de mantenimiento/incidente en admin + app, toggle sin deploy (tabla propuesta `cadenza_system_status`; SQL en plan, **no aplicado**).
- **Logger helper** en paths críticos (billing, webhooks, auth, dispatch, ops agent) — no reescribir ~107 `console.error` en v1.
- **`GET /api/health`** + recomendación monitor free (UptimeRobot).
- **Runbook** `docs/runbooks/incident-response.md`.

## Non-goals

- Aplicar migración en BD compartida; crear cuentas Sentry/Uptime ni pegar secrets (solo Gabriel).
- Plan Sentry de pago, Session Replay, tracing alto, emails a clientes sin OK.
- Nuevo ítem de menú admin; bloqueo de writes en mantenimiento (fase 2).
- Reescritura completa de `console.error`.

## Capabilities

### New Capabilities

- `error-monitoring`: captura, scrubbing, boundaries, alertas y logger crítico vía Sentry free.
- `system-status`: banner bilingüe de mantenimiento/incidente sin deploy ni menú nuevo.
- `health-check`: endpoint de salud con chequeo DB y monitor uptime free externo.

### Modified Capabilities

None.

## Impact

- **Database:** migración propuesta (tabla + RLS) — **REQUIERE APROBACIÓN**; no aplicada en esta fase docs.
- **Admin portal / technician-app:** SDKs, boundaries, banner UI, health route (en implementación posterior).
- **Monthly cost:** **$0** (Sentry Developer + UptimeRobot free).
- **Rollback:** revert PR de implementación; desactivar DSN; `DROP` tabla si se aplicó.
