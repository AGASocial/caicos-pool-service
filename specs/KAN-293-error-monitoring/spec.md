# KAN-293 — Monitoreo de errores (Sentry) con alertas y banner de mantenimiento/incidente

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-293 |
| **Epic** | Observabilidad / operaciones |
| **Related** | Deploy flow en `docs/DEPLOYMENT-GUIDE.md`; logs existentes `cadenza_billing_webhook_events` y ops agent (`admin-portal/src/lib/ops-agent/log.ts`); billing/webhooks Stripe |
| **Status** | Built — shipped to production |
| **PR** | https://github.com/AGASocial/caicos-pool-service/pull/154 |
| **OpenSpec** | `openspec/changes/archive/2026-12-18-kan-293-error-monitoring/` |

> Privacy: sin datos de clientes ni personal. No secrets. Esta rama **no** añade código de producto, **no** aplica SQL, **no** toca dashboards de Vercel/Supabase/Sentry ni crea cuentas.

## What exists today (inventory)

| Piece | Today | Gap |
|-------|-------|-----|
| **Error tracking** | Ningún SDK Sentry (ni otro APM) en `admin-portal` ni `technician-app` | Errores solo en logs de runtime |
| **console.error** | ~107 archivos en `admin-portal` (billing, webhooks, auth, jobs, ops-agent, crons, etc.) | Visible solo en Vercel Runtime Logs (retención corta, sin alertas) |
| **Error boundaries** | Sin `app/error.tsx` ni `app/global-error.tsx` en admin-portal | Crash de React = pantalla blanca / fallo opaco |
| **Mobile crash reporting** | Expo app sin `@sentry/react-native` | Crashes de campo no visibles |
| **Logs de dominio** | `cadenza_billing_webhook_events`; tablas/ops agent log | No sustituyen monitoreo de excepciones |
| **Banner sistema** | No hay estado global de mantenimiento/incidente | Owner: “si falla, enterarnos y sacar un banner” |
| **Health / uptime** | Sin `/api/health` documentado ni monitor externo free | Solo se detecta caída si alguien abre la app |
| **Presupuesto** | Solo free | Plan Sentry Developer; sin Team/Slack pago en v1 |

## Problem

Cuando falla billing, webhooks, auth, despacho o el ops agent, el equipo **no se entera** salvo que revise logs de Vercel a tiempo. No hay ID de error para soporte, no hay boundaries amigables (ES/EN), y no hay forma de informar a office/técnicos de un incidente **sin redeploy**. El owner necesita: alerta → diagnóstico → banner de mantenimiento/incidente → fix → apagar banner.

## Scope

### In scope

1. **Sentry free (Developer)** — admin-portal (`@sentry/nextjs`: client, server, edge, API routes, webhook Stripe, `instrumentation.ts` / `onRequestError`, source maps en build Vercel, `release` = git SHA, `environment`) + technician-app (`@sentry/react-native` + Expo/EAS + EAS Update source maps, release/dist). PII scrubbing (`beforeSend`). Sampling para caber en cuota. Logger helper en rutas críticas (no reescribir los ~107 `console.error` en v1).
2. **Error boundaries** — admin: `global-error.tsx` + `error.tsx` por layout; mobile: ErrorBoundary raíz. Mensaje ES/EN, reintentar, error id.
3. **Alertas** — email a Gabriel: issue nuevo, regresión, spike; digest semanal. Slack opcional más tarde (requiere plan Team).
4. **Banner mantenimiento/incidente** — admin-portal **y** technician-app, toggle **sin deploy**. ADR almacenamiento + SQL/RLS en `plan.md` (no aplicado). Activación sin ítem nuevo de menú.
5. **Runbook de incidente** en `docs/runbooks/`.
6. **Health check** `/api/health` + ADR monitor uptime free.

### Non-goals

- Aplicar migración SQL en BD compartida desde esta rama.
- Crear org/proyectos Sentry, poner `SENTRY_DSN` / `SENTRY_AUTH_TOKEN` en Vercel/EAS, o cambiar settings de producción (solo Gabriel, fuera de chat).
- Sustituir todos los `console.error` (~107) en v1.
- Session Replay activo, tracing alto, o plan Team/Business de pago.
- Emails a clientes finales sin aprobación explícita de Gabriel.
- Nuevo ítem de menú en admin-portal.
- Modo mantenimiento que bloquee escrituras (fase posterior opcional).
- Cambiar flujos de billing/Stripe más allá de captura de errores.

## Límites free verificados (fuentes + fecha)

**Fecha de verificación:** 16 Mar 2026 (consulta a páginas oficiales el día de redacción de esta SDD; revalidar antes de implementar si han pasado >30 días).

### Sentry — plan Developer (Free)

| Límite | Valor (Developer) | Fuente |
|--------|-------------------|--------|
| Precio | $0 | https://sentry.io/pricing/ |
| Usuarios | **1** | idem |
| Errors / mes | **5,000** (sin volume extra; free no permite PAYG) | idem |
| Spans / mes | **5M** | idem |
| Session replays / mes | **50** | idem |
| Logs | 5 GB | idem |
| Attachments | 1 GB | idem |
| Uptime / cron monitors | 1 cada uno | idem |
| Alertas | Email (Issue alerts). **Sin** third-party integrations en Developer | Feature table en pricing |
| Projects | Unlimited | “Included in all plans” |
| Lookback Insights | Team+ en tabla de features; help Aug 2025 menciona ventana Insights 30d en Developer tras cambio | https://www.sentry.help/en/articles/13965033-how-is-my-plan-changing-august-27-2025 |

**Implicación de diseño:** `tracesSampleRate` ≈ 0 (o ≤0.01), `replaysSessionSampleRate` = 0, filtrar ruido, un solo usuario (Gabriel) en la org free.

### Vercel Global Config (ex Edge Config) — Hobby

| Límite | Hobby | Fuente |
|--------|-------|--------|
| Reads | 50,000 / mes | https://vercel.com/docs/global-config/global-config-limits |
| Writes | 250 / mes | idem |
| Stores | 1 | idem |

Cadenza en Pro tendría más writes/hora, pero el banner también debe llegar a **mobile** → preferir almacenamiento compartido (tabla), no solo Vercel.

### Uptime externo free

| Producto | Free | Fuente |
|----------|------|--------|
| **UptimeRobot** | 50 monitors, intervalo 5 min, email/app; uso comercial permitido | https://uptimerobot.com/pricing/ · https://uptimerobot.com/free-uptime-monitoring/ |
| **Better Stack** | 10 monitors + heartbeats, ~3 min; free orientado a personal projects | https://betterstack.com/pricing |
| **Sentry Uptime** | 1 monitor en Developer | pricing Sentry |

**Recomendación:** UptimeRobot free → `GET /api/health` (y opcional homepage). Sentry uptime como backup opcional del mismo endpoint (1 monitor).

## Análisis UX previo

### Usuario y momento

- **Primario (ops):** Gabriel / owner al recibir alerta Sentry o uptime (cualquier hora).
- **Secundario (office):** owner/admin/operations en admin-portal durante un incidente conocido.
- **Secundario (campo):** técnicos en technician-app cuando hay mantenimiento.
- **No es para:** clientes finales del portal de cliente; no emails masivos a clientes en v1.

### Job story

Cuando algo falla en producción, quiero enterarme por alerta, ver un ID de error si un usuario reporta, y poder mostrar un banner de mantenimiento/incidente en portal y app **sin redeploy**, para que el equipo sepa qué pasa mientras se arregla.

### Flujo

1. Sentry (o uptime) envía email → Gabriel abre issue.
2. Evalúa severidad (runbook).
3. Activa banner (script CLI o ruta oculta super-admin) con mensaje ES/EN + severidad + link opcional.
4. Office y técnicos ven el banner en la siguiente carga / poll corto.
5. Fix o revert según deploy flow existente → verificar READY + login + `/api/billing/plans`.
6. Desactiva banner → nota post-mortem breve (issue Sentry / doc interno).
7. **No** se envían emails a clientes sin OK de Gabriel.

### Dónde vive en la navegación

- Banner: **global** (layout dashboard admin + root layout mobile). **No** es ítem de sidebar.
- Pantallas de error: boundaries de Next / ErrorBoundary — no navegación.
- Activación del banner: **sin** nuevo ítem de menú (ver ADR-004: CLI preferido; ruta oculta opcional).
- [x] **No agrega ítem al menú.**

### Wireframe (texto)

**Admin 1280 — banner critical encima del contenido (debajo del header):**

```
┌─ Header (Hoy | Operación | …)  Cmd-K  [perfil] ─┐
├─────────────────────────────────────────────────┤
│ ⚠ role=alert  Mantenimiento programado          │
│ Estamos corrigiendo un fallo de facturación.    │
│ Más info →  [dismiss ×] (solo severity≠critical)│
├─────────────────────────────────────────────────┤
│  PageHeader / contenido habitual                │
└─────────────────────────────────────────────────┘
```

**Admin 375:** mismo banner full-width; texto `break-words`; dismiss ≥44px hit target.

**Technician app:**

```
┌─────────────────────┐
│ ⚠ Incidente         │
│ App en modo lectura │
│ temporal. Reintenta │
│ en 15 min.          │
├─────────────────────┤
│ Lista de trabajos…  │
└─────────────────────┘
```

**Error boundary admin (`error.tsx`):**

```
Algo salió mal
No pudimos mostrar esta página.
ID de error: abc123def
[ Reintentar ]   [ Ir a Hoy ]
```

**global-error.tsx:** mismo mensaje (sin depender del layout roto); locale por cookie/default.

### Empty, loading, error y otros estados

| State | Qué ve el usuario |
|-------|-------------------|
| **Banner off** | Nada; layout normal. |
| **Banner loading** | Sin flash de contenido falso: no mostrar banner hasta saber `active`; opcional skeleton 1 línea solo si el fetch tarda >300ms. |
| **Banner active** | Barra full-width; `role="status"` (info/warning) o `role="alert"` (critical); contraste AA; link opcional; dismiss solo info/warning (sessionStorage). Critical **no** dismissible. |
| **Banner fetch fail** | Fallo silencioso (no banner); no bloquear la app. |
| **Error boundary** | Mensaje amable ES/EN + Reintentar + error id (Sentry event id si existe). Sin stack en UI. |
| **Health down** | Usuario externo: monitor alerta a Gabriel; UI app no depende del health check. |

### Copy (en / es)

| Key | en | es |
|-----|----|----|
| `systemStatus.severityInfo` | Notice | Aviso |
| `systemStatus.severityWarning` | Service disruption | Interrupción del servicio |
| `systemStatus.severityCritical` | Maintenance | Mantenimiento |
| `systemStatus.dismiss` | Dismiss | Cerrar |
| `systemStatus.learnMore` | Learn more | Más información |
| `errorBoundary.title` | Something went wrong | Algo salió mal |
| `errorBoundary.body` | We couldn’t show this page. Try again. If it keeps happening, contact support with the error ID. | No pudimos mostrar esta página. Reintenta. Si sigue pasando, contacta soporte con el ID de error. |
| `errorBoundary.retry` | Try again | Reintentar |
| `errorBoundary.errorId` | Error ID: {id} | ID de error: {id} |
| `errorBoundary.goHome` | Go to Today | Ir a Hoy |

Mensajes del banner (`message_en` / `message_es`) son **contenido operativo** en BD, no keys next-intl fijas.

### Accesibilidad (web-design-guidelines)

- Banner: semántica `role="status"` + `aria-live="polite"` (info/warning) o `role="alert"` + `aria-live="assertive"` (critical).
- Contraste AA texto/fondo por severidad (p. ej. amber/red sobre fondo sólido, no solo color).
- Dismiss: `<button>` con `aria-label`; focus-visible ring; no `outline-none` sin reemplazo.
- No atrapar foco; no overlay modal para el banner.
- `prefers-reduced-motion` si hay animación de entrada.
- Texto largo: `break-words` / `min-w-0`.

### UX acceptance criteria

- [ ] **AC-UX-1:** Flujos de incidente y error no añaden ítems al sidebar; banner es global.
- [ ] **AC-UX-2:** Colocación: layout dashboard (admin) + root (mobile); activación vía CLI/ruta oculta documentada.
- [ ] **AC-UX-3:** Wireframes de banner y error screens coinciden con lo shipped.
- [ ] **AC-UX-4:** Estados loading/off/active/fail del banner y error boundary según tabla.
- [ ] **AC-UX-5:** Copy en/es de keys arriba; mensajes de incidente bilingües desde BD.

## Requirements

1. **Sentry admin-portal:** SDK Next.js en client/server/edge; captura en API routes y `app/api/webhooks/stripe`; `instrumentation.ts` con `onRequestError`; source maps upload en CI/Vercel build; `release` = git SHA; `environment` ∈ {production, develop, preview}.
2. **Sentry technician-app:** `@sentry/react-native` con Expo; source maps EAS Build + EAS Update; release/dist configurados.
3. **PII:** context solo `user.id`, `company_id`, `role`. `beforeSend` elimina emails, nombres, direcciones, access codes, payment data; scrub bodies/headers/cookies.
4. **Cuota:** tracing off o sample ≤1%; replays off; sampling de errores si hace falta para ≤5k/mes.
5. **Logger v1:** helper `logError` / `captureException` usado en paths críticos listados (no los 107 archivos).
6. **Boundaries:** `global-error.tsx`, route `error.tsx`, mobile ErrorBoundary con AC-UX.
7. **Alertas:** email a Gabriel — new issue, regression, spike; weekly digest. Umbrales en `decisions.md`.
8. **Banner:** lectura pública del estado activo; escritura solo service role / super-admin script; UI en admin + mobile.
9. **Health:** `GET /api/health` comprueba reachability DB; monitor free externo (recomendación UptimeRobot).
10. **Runbook:** documento en `docs/runbooks/incident-response.md`.
11. **Coste:** $0/mes en v1.

## Paths críticos para logger v1 (lista; no reescribir todo)

| Área | Paths (aprox.) |
|------|----------------|
| **Billing** | `lib/billing/billing.service.ts`, `lib/billing/server.ts`, `api/billing/**`, `components/billing/**` (errores de carga) |
| **Webhooks** | `api/webhooks/stripe/route.ts`, `api/webhooks/payu/route.ts`, `lib/billing/adapters/stripe-webhook.normalizer.ts` |
| **Auth** | `api/auth/register`, `login`, `callback`, `forgot-password`, `session`, `oauth/start`, `logout`; `lib/auth.ts`; `components/auth/auth-form.tsx` |
| **Dispatch / jobs** | `api/jobs/route.ts`, `api/jobs/[id]/route.ts`, `api/routes/**/generate-jobs` |
| **Ops agent** | `lib/ops-agent/tools.ts`, `mentions.ts`, `api/ops-agent/**` |
| **Crons sensibles** | `api/cron/process-grace-expirations`, `process-trial-reminders`, `monday-digest` |

El resto de `console.error` queda para oleadas posteriores.

## Acceptance criteria → tests

| AC | Requirement | Test |
|----|-------------|------|
| **AC-1** | Evento de error de API/route llega a Sentry en preview/staging con `release` y `environment` | Test de integración con DSN de test / spy del SDK; o checklist Gabriel en org free |
| **AC-2** | `beforeSend` elimina email/Authorization/cookie/body de pago de un evento sintético | Unit test del scrubber |
| **AC-3** | User context solo id + company_id + role | Unit test setUser |
| **AC-4** | `error.tsx` / `global-error` muestran título, reintentar, error id (ES/EN) | Component / Playwright |
| **AC-5** | Mobile ErrorBoundary muestra mensaje + retry | Maestro o unit RN |
| **AC-6** | Logger en webhook Stripe llama capture además de log local | Unit con mock Sentry |
| **AC-7** | Banner activo visible en admin layout (EN/ES según locale) | Playwright |
| **AC-8** | Banner activo visible en technician root | Maestro / component |
| **AC-9** | Banner inactive → no se renderiza | idem |
| **AC-10** | Critical banner no dismissible; info sí | Component |
| **AC-11** | RLS: anon/authenticated SELECT solo filas activas/vigentes; INSERT/UPDATE denegado a roles normales | SQL policy test / review |
| **AC-12** | `GET /api/health` → 200 si DB ok, 503 si no | Route test |
| **AC-13** | Sin nuevo ítem de menú | Nav snapshot / AC-UX-1 |
| **AC-14** | Runbook existe y lista pasos detect→…→post-mortem | Doc review |
| **AC-15** | Alert rules documentadas (new/regression/spike/digest) | Checklist Gabriel en Sentry UI |

## Open questions (cada una con recomendación)

1. **¿Una org Sentry con 2 projects (admin + mobile) o dos orgs?**  
   **Recomendación:** una org, dos projects (`cadenza-admin-portal`, `cadenza-technician-app`). Cuota de errors es por org; un solo usuario free. Más simple para alertas.

2. **¿Tabla `cadenza_system_status` vs Vercel Global Config vs JSON estático?**  
   **Recomendación:** **tabla** (ADR-003). Sirve a web + mobile vía Supabase; writes auditables; free en Supabase existente. Global Config es Vercel-only y writes Hobby limitados. JSON en repo exige deploy.

3. **¿Cómo activar el banner sin menú nuevo?**  
   **Recomendación:** script `admin-portal/scripts/system-status.ts` (service role local, solo Gabriel) + documentar en runbook. Opcional fase 1.1: ruta oculta `/[locale]/ops/system-status` gated por allowlist de user id — **sin** link en nav.

4. **¿Umbral de spike?**  
   **Recomendación:** alerta si ≥20 eventos del mismo issue en 1h **o** ≥50 eventos totales en 10 min (ajustar tras primera semana de baseline). New issue + regression: notify always (email).

5. **¿Tracing sample rate 0 o 0.01?**  
   **Recomendación:** **0** en production v1 (ahorra spans y ruido). Encender 0.01 solo al depurar un incidente concreto.

6. **¿UptimeRobot vs Better Stack vs solo Sentry uptime?**  
   **Recomendación:** **UptimeRobot free** (comercial OK, 50 monitors) apuntando a `/api/health`. Sentry uptime (1) opcional duplicado.

7. **¿Poll del banner cada cuánto?**  
   **Recomendación:** fetch al montar layout + revalidate cada **60s** (admin); mobile al focus/app state active + 60s. Cache `Cache-Control: max-age=30` en API pública si existe.

8. **¿Modo bloqueo de writes en mantenimiento?**  
   **Recomendación:** **fuera de v1**. Solo banner informativo. Fase 2: flag `block_writes` que middleware/API respeten.

9. **¿PayU webhook en logger v1?**  
   **Recomendación:** **sí**, mismo nivel que Stripe (ruta ya tiene `console.error`).

## Data model & API (propuesto; no aplicado)

Ver SQL completo en `plan.md`. Resumen:

- Tabla `cadenza_system_status` (fila singleton o historial con `active`).
- `GET /api/system-status` (o lectura directa Supabase anon) — mensaje activo vigente.
- `GET /api/health` — `{ ok, db, version?, release? }`.

## Edge cases

- Varias filas `active=true`: tomar la de mayor severidad y `starts_at` más reciente; script debe desactivar la anterior.
- `ends_at` pasado: tratar como inactive aunque `active=true` (query filtra vigencia).
- Sentry DSN ausente: logger no-op + `console.error` (no tumbar request).
- Preview deployments: `environment=preview`; alertas de spike solo production (filtro Sentry).
- Cuota 5k casi llena: bajar sample / filtrar `ResizeObserver` / network abort conocidos.

## Migration / shared DB

**Sí — migración propuesta** para el banner. SQL + rollback + RLS en `plan.md` bajo **REQUIERE APROBACIÓN DE GABRIEL (BD compartida `ejhrfnauifgvopshnnuv`)**. **No aplicar** desde esta rama ni por agentes.

## Pasos manuales de Gabriel (fuera de agentes / chat)

1. Crear org Sentry free con **byagasocial@gmail.com**; projects admin + mobile.
2. Crear DSN(s); generar `SENTRY_AUTH_TOKEN` (scope source maps) — **pegar solo en Vercel / EAS secrets**, nunca en chat ni en el repo.
3. Variables (nombres): `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`, y equivalentes Expo (`EXPO_PUBLIC_SENTRY_DSN`, etc.).
4. Configurar alert rules email (new issue, regression, spike, weekly digest) → su email.
5. Aprobar y correr SQL del banner en SQL editor (o migration deploy aprobado).
6. (Opcional) Cuenta UptimeRobot free + monitor a production `/api/health`.
7. Aprobar esta SDD antes de código de producto.

## Non-goals / costs

- **Monthly cost v1:** **$0** (Sentry Developer + UptimeRobot free + Supabase existente).
- **Vercel / EAS / Sentry dashboards:** solo Gabriel.
- **Sin PR a main** desde la rama de spec.

## As built

Shipped in PR https://github.com/AGASocial/caicos-pool-service/pull/154 (squash `2392952`); released to main via https://github.com/AGASocial/caicos-pool-service/pull/156 (merge `02c8a48`). Jira: https://agasocial.atlassian.net/browse/KAN-293.

- Sentry no-op without DSN: `@sentry/nextjs` (admin) + `@sentry/react-native` (Expo); tracing/replays 0; release/environment from Vercel/EAS env.
- Scrubber + `logError` on critical paths (billing, Stripe/PayU webhooks, auth, jobs/dispatch, ops-agent, sensitive crons).
- Error UIs: `global-error.tsx`, `[locale]/error.tsx`, mobile `RootErrorBoundary`.
- Banner: `SystemStatusBanner` in admin `LayoutWrapper` + technician `(app)/_layout`; polls 60s; silent if table missing.
- Migration `cadenza_system_status` applied on shared DB before release (`supabase/migrations/20260317120000_cadenza_system_status.sql` + rollback).
- CLI: `admin-portal/scripts/system-status.ts` (service role local).
- Health: `GET /api/health`.
- Admin lockfile regenerated so `npm ci` installs `@swc/helpers@0.5.24`.
- No new admin nav items.
- OpenSpec archived → `openspec/specs/error-monitoring`, `health-check`, `system-status`.
- Sentry DSN / alert rules / UptimeRobot remain Gabriel-owned production settings.
