# KAN-292 — Plan técnico (MCP connector v1)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-292 |
| **Status** | Spec only — **no implementar en esta rama** |
| **OpenSpec** | `openspec/changes/kan-292-mcp-connector/` |

## Enfoque

1. Añadir ruta MCP en admin-portal con **`mcp-handler` v2** + `@modelcontextprotocol/server` v2 (Streamable HTTP; target MCP **2026-07-28**, fallback legacy del SDK).
2. Publicar **RFC 9728** PRM en `/.well-known/oauth-protected-resource` apuntando al authorization server de Supabase.
3. Auth **opción A:** Supabase Auth OAuth 2.1 Server (beta) — PKCE + DCR; clientes manuales para Claude/ChatGPT; consent UI en portal; revoke en Settings.
4. Registrar 8 tools de solo lectura que reutilizan helpers existentes; JWT de usuario → Supabase client (RLS); audit + rate limit.
5. Publicar Claude primero; luego OpenAI.
6. Migración de audit log: SQL abajo **solo documentada** — **REQUIERE APROBACIÓN DE GABRIEL** — no aplicar desde automatización.

## Componentes

| Área | Cambio (futuro PR de producto) |
|------|--------------------------------|
| **MCP route** | `admin-portal/src/app/api/mcp/route.ts` — `createMcpHandler` / `withMcpAuth` |
| **PRM** | `admin-portal/src/app/.well-known/oauth-protected-resource/route.ts` (o equivalente App Router) |
| **OpenAI challenge** | `/.well-known/openai-apps-challenge` cuando se publique en OpenAI |
| **OAuth consent** | `admin-portal/src/app/[locale]/oauth/consent/page.tsx` (+ API approve/deny según docs Supabase) |
| **Connected apps** | `/settings/connected-apps` + entrada en `SettingsNav` (no `Navigation.tsx`) |
| **Tools** | `admin-portal/src/lib/mcp/tools/*.ts` — wrap de `jobs-list`, routes, properties, team, payroll-export, billing-exceptions, service_reports |
| **AuthZ** | Validar JWT (JWKS), exigir `client_id`, mapear `auth.uid()` → profile → `company_id` / `role` |
| **Audit** | Insert en `cadenza_mcp_tool_calls` (tras migración aprobada) |
| **Rate limit** | Store en memoria/edge o tabla; clave `user_id` |
| **Deps** | `mcp-handler@2`, `@modelcontextprotocol/server@2`, `zod` (alinear con portal) |
| **Mobile** | Ninguno |
| **Docs** | Privacy/terms (Gabriel); este SDD |

## Arquitectura (resumen)

```
ChatGPT / Claude  --Streamable HTTP-->  https://admin.cadenzaops.com/api/mcp
                                            |
                                            | Bearer JWT (OAuth)
                                            v
                                      Validar JWKS / iss / exp / client_id
                                            |
                                            v
                                      createAuthenticated client (user JWT)
                                            |
                                            v
                                      Tools → PostgREST + RLS (company del token)
                                            |
                                            v
                                      Audit row + rate limit
```

Authorization server: Supabase (`https://<project-ref>.supabase.co/auth/v1/...` endpoints OAuth).  
Resource: `https://admin.cadenzaops.com/api/mcp`.

## Auth — mitigaciones conocidas (Supabase beta)

| Gap | Mitigación v1 |
|-----|----------------|
| Sin CIMD | Clientes pre-registrados (`oauth_anthropic_creds`, redirect `https://claude.ai/api/mcp/auth_callback`); ChatGPT modo «provided» si disponible; DCR como fallback |
| `aud` fijo `"authenticated"` (sin RFC 8707 resource-bound) | Aceptar `aud` autenticado **solo** si el token trae `client_id` de cliente OAuth allowlisteado; validar `iss`/`exp`/firma; Custom Access Token Hook futuro si Supabase lo permite para aud; plan B Better Auth |
| DCR ~10/h/IP compartida | Preferir clientes manuales; documentar en runbook de soporte |

## Tools → queries (detalle)

| Tool | Query / helper | Tablas |
|------|----------------|--------|
| `list_jobs` | `fetchJobsInRange` / `countJobsByStatus` (`jobs-list.ts`) | `cadenza_service_jobs`, `cadenza_properties`, `cadenza_profiles`, `cadenza_routes`, `cadenza_visit_reasons` |
| `get_route` | Patrón `/api/routes` + jobs del técnico/fecha | `cadenza_routes`, `cadenza_route_stops`, `cadenza_service_jobs` |
| `search_customers` | Select ilike en properties (API properties) | `cadenza_properties` — **omitir** `gate_code` |
| `get_customer` | Property by id + resumen jobs/reports | `cadenza_properties`, jobs, reports — sin `gate_code` |
| `list_technicians` | Patrón `GET /api/team` | `cadenza_profiles` |
| `get_payroll_summary` | Lógica `GET /api/reports/jobs/payroll` + `buildPayrollTotals` / summary | jobs completed + price history; role gate owner/admin |
| `get_billing_summary` | `billing-exceptions` helpers / `GET /api/reports/billing-exceptions` | properties, jobs, schedules — **no** `cadenza_billing_invoices` |
| `get_service_reports` | Select reports + job | `cadenza_service_reports`, `cadenza_service_jobs` |

Contrato de listas: `total_count`, sample ≤25, `truncated` (alineado KAN-291).

## Publicación

### Claude (primero)

1. Plan Claude de pago; portal `claude.ai/directory/manage`.
2. Custom connector → Community listing (sin domain verification).
3. Opcional: Verified más adelante.
4. Redirect OAuth: `https://claude.ai/api/mcp/auth_callback`.

### OpenAI (después)

1. Verificación de identidad.
2. ZIP: plugin + `mcp.json`.
3. Domain challenge: `/.well-known/openai-apps-challenge`.
4. Demo account **sin MFA** — tenant QA «Sim Pools» (sintético).
5. 5 casos positivos + 3 negativos; demo video.
6. Privacy / terms / support: `https://www.cadenzaops.com/privacy.html`, `/terms.html` (+ support URL existente).
7. Privacy update: terceros AI (OpenAI, Anthropic) — OK Gabriel.

## Testing

| Capa | Qué |
|------|-----|
| MCP Inspector | List tools + call cada tool en local → Development |
| Claude | Custom connector E2E |
| RLS | Dos tenants QA; token A vs datos B |
| Roles | payroll 403 para operations/technician |
| Safety | Fixtures con `gate_code` no aparecen en JSON tool |
| E2E | Solo Development; nunca prod customer data |

## Coste / migración

- **Migración:** sí para audit log MCP (abajo) — **no aplicar** hasta OK Gabriel. OAuth Server = setting Dashboard (Gabriel), no SQL de app.
- **Coste mensual incremental:** $0 infra nueva si se usa Supabase OAuth (incluido en MAU del plan). Better Auth fallback = self-host OSS ($0 licencia). WorkOS/Stytch/etc. solo si se abandona la opción A.

---

## REQUIERE APROBACIÓN DE GABRIEL (BD compartida)

No ejecutar contra staging/producción desde tooling automático. Gabriel revisa, corre en SQL editor o deploy de migración aprobado, y confirma conteos.

### Forward SQL (ilustrativo)

```sql
-- KAN-292: audit log for remote MCP tool calls (read-only connector)
-- DO NOT APPLY without Gabriel approval.

CREATE TABLE IF NOT EXISTS public.cadenza_mcp_tool_calls (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.cadenza_companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.cadenza_profiles(id),
  oauth_client_id TEXT,
  tool_name TEXT NOT NULL,
  args_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  result_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('ok', 'error', 'denied', 'rate_limited')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.cadenza_mcp_tool_calls IS
  'KAN-292: append-only audit of remote MCP tool invocations (ChatGPT/Claude). No customer payloads beyond short summaries.';

CREATE INDEX IF NOT EXISTS idx_cadenza_mcp_tool_calls_company_created
  ON public.cadenza_mcp_tool_calls (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cadenza_mcp_tool_calls_user_created
  ON public.cadenza_mcp_tool_calls (user_id, created_at DESC);

ALTER TABLE public.cadenza_mcp_tool_calls ENABLE ROW LEVEL SECURITY;

-- Office roles of same company may SELECT; INSERT only as self (tool server uses user JWT).
DROP POLICY IF EXISTS "Office can view mcp tool calls" ON public.cadenza_mcp_tool_calls;
CREATE POLICY "Office can view mcp tool calls"
  ON public.cadenza_mcp_tool_calls FOR SELECT
  TO authenticated
  USING (
    company_id = public.get_my_company_id()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

DROP POLICY IF EXISTS "Users insert own mcp tool calls" ON public.cadenza_mcp_tool_calls;
CREATE POLICY "Users insert own mcp tool calls"
  ON public.cadenza_mcp_tool_calls FOR INSERT
  TO authenticated
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND user_id = auth.uid()
  );

-- No UPDATE/DELETE for authenticated (append-only).
REVOKE ALL ON TABLE public.cadenza_mcp_tool_calls FROM PUBLIC;
REVOKE ALL ON TABLE public.cadenza_mcp_tool_calls FROM anon;
GRANT SELECT, INSERT ON TABLE public.cadenza_mcp_tool_calls TO authenticated;
GRANT ALL ON TABLE public.cadenza_mcp_tool_calls TO service_role;
```

### Rollback SQL

```sql
-- KAN-292 rollback: drop MCP audit table
DROP POLICY IF EXISTS "Users insert own mcp tool calls" ON public.cadenza_mcp_tool_calls;
DROP POLICY IF EXISTS "Office can view mcp tool calls" ON public.cadenza_mcp_tool_calls;
DROP TABLE IF EXISTS public.cadenza_mcp_tool_calls;
```

## Rollback de producto (futuro)

1. Feature flag / no publicar ruta MCP en edge config; o devolver 503 en `/api/mcp`.
2. Revocar clientes OAuth en Dashboard Supabase.
3. Retirar listings Claude/OpenAI.
4. Si se aplicó migración: rollback SQL arriba.

## Orden de implementación sugerido (post-aprobación)

1. PRM + stub MCP + Inspector sin tools privadas.
2. OAuth + consent + connected apps.
3. Tools una a una + tests RLS.
4. Audit migration (Gabriel) + rate limit.
5. Claude custom → Community.
6. OpenAI package + challenge + privacy.
