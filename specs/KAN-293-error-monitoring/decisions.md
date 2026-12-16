# KAN-293 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-293

---

## ADR-001: Sentry Developer (free) como única plataforma de errores v1

**Status:** Proposed (recommend accept)

### Context

No hay APM. Presupuesto $0. Vercel logs no alertan. Sentry Developer (verificado 16 Mar 2026 en https://sentry.io/pricing/): 5k errors/mes, 1 usuario, email alerts, sin third-party integrations, sin PAYG en free.

### Options

1. Sentry Developer free  
2. Better Stack free exceptions (límites/personal-use)  
3. Solo Vercel logs + UptimeRobot  
4. Sentry Team ($29) para Slack ya

### Decision

**(1)** Sentry Developer. Una org, dos projects. Tracing/replays off. Alertas email a Gabriel.

### Consequences

- Un solo asiento (Gabriel).  
- Sin Slack nativo hasta Team.  
- Hay que vigilar cuota 5k/mes.

---

## ADR-002: Sampling agresivo y sin Session Replay

**Status:** Proposed (recommend accept)

### Context

Free no permite overage. Spans 5M y 50 replays existen pero consumen producto y ruido.

### Decision

`tracesSampleRate = 0`, replays = 0 en production v1. Error sampling 1.0 al inicio; bajar si proyección >4k.

### Consequences

- Menos telemetría de performance; suficiente para “enterarnos de fallos”.  
- Se puede subir sample temporalmente en un release de debug.

---

## ADR-003: Banner en tabla `cadenza_system_status` (no Global Config / no JSON)

**Status:** Proposed (recommend accept)

### Context

Requisito: toggle **sin deploy**, admin **y** mobile. Alternativas free:

| | Tabla Supabase | Vercel Global Config | JSON/env en repo |
|--|----------------|----------------------|------------------|
| Sin deploy | Sí (write SQL/script) | Sí (API/dashboard) | No |
| Mobile nativo | Sí (Supabase) | No (solo vía admin API) | No |
| Free limits | Incluido en proyecto | Hobby: 50k reads / 250 writes (https://vercel.com/docs/global-config/global-config-limits, verificado 16 Mar 2026) | N/A |
| Multi-tenant risk | Mitigado: write solo service role | Write = quien tenga token Vercel | N/A |

### Decision

**Tabla** + RLS SELECT público de filas activas; writes solo service role / script Gabriel. SQL en `plan.md` **sin aplicar** hasta aprobación.

### Consequences

- Migración compartida necesita OK Gabriel.  
- Un modelo para web y app.  
- No nuevo menú admin.

---

## ADR-004: Activación del banner vía CLI (no menú; ruta oculta opcional)

**Status:** Proposed (recommend accept)

### Context

Regla UX Cadenza: no nuevo ítem de menú sin justificación SDD. El banner es **global cross-tenant** — no debe editarse desde un owner de un solo company vía UI normal.

### Options

1. Script CLI + service role local  
2. Ruta oculta `/ops/system-status` allowlist user id  
3. Nuevo ítem Configuración  
4. Solo Supabase SQL editor manual

### Decision

**(1) primario** + documentar **(4)** como emergencia. **(2)** opcional fase 1.1 sin link en nav. **Rechazar (3).**

### Consequences

- Cumple “no menú”.  
- Depende de disciplina operativa (runbook).  
- Menor riesgo de abuso multi-tenant.

---

## ADR-005: PII scrubbing estricto (ids only)

**Status:** Proposed (recommend accept)

### Context

Repo público + SaaS multi-tenant; Stripe/webhooks manejan datos sensibles. Free Sentry no es excusa para filtrar PII.

### Decision

Context: `user.id`, `company_id`, `role` solamente. `beforeSend` elimina email, nombre, dirección, access codes, payment payloads, headers `Authorization`/`Cookie`, bodies de request. No adjuntar formularios de pago.

### Consequences

- Debugging a veces necesita correlacionar por id en Supabase Dashboard (Gabriel).  
- Tests unitarios del scrubber son obligatorios (AC-2).

---

## ADR-006: Logger gradual en paths críticos

**Status:** Proposed (recommend accept)

### Context

~107 archivos con `console.error`. Reescribir todo en v1 diluye foco y riesgo de diff enorme.

### Decision

Helper + lista de paths en `spec.md` (billing, webhooks, auth, dispatch/jobs, ops agent, crons sensibles). Resto en backlog.

### Consequences

- Cobertura incompleta al inicio; alertas cubren uncaught + boundaries + paths críticos.  
- Oleadas posteriores medibles.

---

## ADR-007: Health check + UptimeRobot free

**Status:** Proposed (recommend accept)

### Context

Sentry no detecta “proceso muerto sin errores”. Free uptime:

- UptimeRobot: 50 monitors / 5 min, comercial OK (https://uptimerobot.com/pricing/)  
- Better Stack free: 10 monitors, tono “personal projects”  
- Sentry: 1 uptime monitor en Developer

### Decision

Implementar `GET /api/health` (DB ping). Monitor primario **UptimeRobot** → email Gabriel. Opcional: 1 Sentry uptime al mismo URL.

### Consequences

- Una cuenta free más (Gabriel).  
- Falsos positivos posibles (cold start) — umbral “down after 2 fails” en UptimeRobot.

---

## ADR-008: Alertas email-only; Slack después

**Status:** Proposed (recommend accept)

### Context

Developer plan: sin third-party integrations en feature table de pricing (16 Mar 2026).

### Decision

Email only v1. Slack cuando/si se paga Team o se usa webhook genérico fuera de Sentry (no prioritario).

### Consequences

- Gabriel debe tener email en el teléfono.  
- Sin canal equipo hasta Team.

---

## ADR-009: Sin bloqueo de writes en v1

**Status:** Proposed (recommend accept)

### Context

Owner pidió banner informativo. Bloquear POST global es riesgoso (técnicos offline, webhooks Stripe).

### Decision

Banner only. `block_writes` = fase 2 explícita.

### Consequences

- Usuarios pueden seguir intentando mutaciones durante incidente (aceptable con mensaje claro).
