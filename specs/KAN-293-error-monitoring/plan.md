# KAN-293 — Plan técnico

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-293 |
| **Status** | Spec only — **sin implementación de producto en esta rama** |

## Approach (cuando Gabriel apruebe implementación)

### Fase A — Sentry admin-portal

1. Añadir `@sentry/nextjs`; wizard o config manual: `sentry.client.config.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`.
2. `instrumentation.ts` + `onRequestError` (App Router).
3. Env (nombres solo): `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT`.
4. Build Vercel: upload source maps; `release` = `VERCEL_GIT_COMMIT_SHA` (o `GITHUB_SHA`); `environment` desde `VERCEL_ENV`.
5. `tracesSampleRate: 0`, replays off; `beforeSend` + `beforeSendTransaction` scrubbers.
6. `setUser({ id })` + tags `company_id`, `role` tras auth — nunca email/nombre.

### Fase B — Sentry technician-app

1. `@sentry/react-native` + config Expo (`app.config` plugins).
2. EAS Build + EAS Update: source maps / dist; `release` semver+SHA, `dist` = update id.
3. Mismo scrubbing y sample rates.

### Fase C — Logger crítico

1. `admin-portal/src/lib/observability/log-error.ts` (nombre final libre): `console.error` + `Sentry.captureException`.
2. Sustituir en la lista de paths de `spec.md` (billing, webhooks Stripe/PayU, auth, jobs/dispatch, ops-agent, crons sensibles).

### Fase D — Error boundaries

1. `admin-portal/src/app/global-error.tsx`
2. `admin-portal/src/app/[locale]/error.tsx` (y/o bajo `(dashboard)`)
3. Technician: ErrorBoundary en root `_layout`
4. Keys next-intl + i18n móvil según patrón existente

### Fase E — Banner system-status

1. Migración (tras aprobación) + client read
2. Componente `SystemStatusBanner` en layout admin + mobile
3. Script CLI `scripts/system-status.ts` para activate/deactivate
4. API opcional `GET /api/system-status` si no se usa cliente Supabase directo

### Fase F — Health + uptime + runbook

1. `GET /api/health` — SELECT 1 / ping Supabase; 200/503; sin secrets en body
2. Documentar monitor UptimeRobot
3. Publicar `docs/runbooks/incident-response.md`

## Components

| Area | Change |
|------|--------|
| DB | Tabla `cadenza_system_status` + RLS (aprobación Gabriel) |
| Admin | Sentry, boundaries, banner, health, logger, script |
| Mobile | Sentry RN, ErrorBoundary, banner |
| Docs | Runbook + esta SDD |
| Gabriel | Org Sentry, secrets Vercel/EAS, alert rules, SQL, UptimeRobot |

## Sampling / cuota (free 5k errors)

| Setting | Production v1 |
|---------|---------------|
| `tracesSampleRate` | `0` |
| `profilesSampleRate` | `0` |
| `replaysSessionSampleRate` | `0` |
| `replaysOnErrorSampleRate` | `0` |
| Error sample | `1.0` al inicio; bajar a `0.2` si proyección >4k/mes |
| Ignore | bot 404 ruido, `AbortError`, resize observer conocidos |

Alertas **solo** `environment:production` para spike/regression ruidosas; preview puede capturar sin alertar.

## Alertas (umbrales propuestos)

| Regla | Condición | Canal | Quién |
|-------|-----------|-------|-------|
| New issue | Primer evento de un issue en production | Email | Gabriel (`byagasocial@gmail.com`) |
| Regression | Issue resuelto vuelve a ocurrir | Email | Gabriel |
| Spike | ≥20 eventos mismo issue / 1h **o** ≥50 eventos proyecto / 10 min | Email | Gabriel |
| Weekly digest | Resumen semanal issues | Email | Gabriel |
| Slack | — | Diferido | Requiere Sentry Team (integraciones third-party) |

Ajustar tras 7–14 días de baseline.

---

## REQUIERE APROBACIÓN DE GABRIEL (BD compartida)

**Proyecto Supabase:** `ejhrfnauifgvopshnnuv` (no ejecutar desde agentes ni esta rama).

Do **not** run against production/staging from automated tooling. Gabriel reviews, runs in Supabase SQL editor or via approved migration deploy, and confirms.

### Forward SQL (illustrative — dated file under `supabase/migrations/` when implementing)

```sql
-- KAN-293: system status banner (maintenance / incident)
-- UNAPPLIED — awaiting Gabriel approval

CREATE TABLE IF NOT EXISTS public.cadenza_system_status (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  active BOOLEAN NOT NULL DEFAULT false,
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warning', 'critical')),
  message_en TEXT NOT NULL,
  message_es TEXT NOT NULL,
  link_url TEXT,
  starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT cadenza_system_status_messages_nonempty
    CHECK (length(trim(message_en)) > 0 AND length(trim(message_es)) > 0)
);

CREATE INDEX IF NOT EXISTS cadenza_system_status_active_vigency_idx
  ON public.cadenza_system_status (active, starts_at DESC)
  WHERE active = true;

COMMENT ON TABLE public.cadenza_system_status IS
  'KAN-293: global maintenance/incident banner; public read of active rows; writes via service role only';

ALTER TABLE public.cadenza_system_status ENABLE ROW LEVEL SECURITY;

-- Public read of currently effective banners (anon + authenticated)
CREATE POLICY cadenza_system_status_select_active
  ON public.cadenza_system_status
  FOR SELECT
  TO anon, authenticated
  USING (
    active = true
    AND starts_at <= now()
    AND (ends_at IS NULL OR ends_at > now())
  );

-- No INSERT/UPDATE/DELETE for anon/authenticated (service role bypasses RLS)
-- Super-admin app writes MUST use service role script or a SECURITY DEFINER function
-- gated by an allowlisted user id — do not open broad owner writes.

-- Optional helper for future gated writes (still prefer CLI + service role in v1)
-- CREATE OR REPLACE FUNCTION ... — omit until product needs UI write path.
```

### Rollback SQL

```sql
-- KAN-293 rollback
DROP POLICY IF EXISTS cadenza_system_status_select_active ON public.cadenza_system_status;
DROP TABLE IF EXISTS public.cadenza_system_status;
```

### RLS notes

- SELECT público solo filas activas y vigentes → OK para banner (no PII).
- Escritura **no** vía rol `authenticated` genérico (evita que cualquier owner de cualquier tenant apague/encienda el banner global).
- Activación: script local con `SUPABASE_SERVICE_ROLE_KEY` en máquina de Gabriel, o Edge Function protegida — **nunca** commit del service role.

### Seed

Ninguno. Banner off por defecto (tabla vacía o `active=false`).

## Activación del banner (sin menú)

```bash
# Ejemplo — implementación posterior; service role solo en entorno local de Gabriel
cd admin-portal
npx tsx scripts/system-status.ts activate \
  --severity critical \
  --en "We are fixing a billing outage. Please retry shortly." \
  --es "Estamos corrigiendo un fallo de facturación. Reintenta en breve." \
  --link https://status.example.invalid
npx tsx scripts/system-status.ts deactivate
```

Justificación: cumple “sin ítem de menú”, evita UI multi-tenant peligrosa, auditable por quien tiene la key.

## Health check (contrato propuesto)

`GET /api/health`

```json
{ "ok": true, "db": "up", "release": "<sha>" }
```

- 200 si DB responde en timeout corto (p. ej. 2s).
- 503 si DB falla: `{ "ok": false, "db": "down" }`.
- Sin auth; sin datos de tenant; rate-limit razonable en Vercel si es abuso.

## Alternativas de almacenamiento (resumen; ADR en decisions.md)

| Opción | Pros | Contras |
|--------|------|---------|
| **Tabla Supabase** | Web+mobile; $0; RLS; sin deploy | Requiere migración aprobada |
| Global Config (ex Edge Config) | Lectura rápida edge | Vercel-only; mobile indirección; Hobby 250 writes/mes |
| JSON en repo / env | Simple | **Requiere deploy** — viola requisito |

**Decisión propuesta:** tabla.

## Runbook

Contenido canónico: `docs/runbooks/incident-response.md` (borrador en esta rama de docs).

## Rollback de implementación (código)

1. Revert PR; quitar env Sentry de Vercel/EAS (Gabriel).
2. Si tabla aplicada: rollback SQL arriba.
3. Desactivar monitors UptimeRobot.

## Coste

**$0/mes** v1. Subir a Sentry Team solo si se necesita Slack multi-user o cuota >5k.
