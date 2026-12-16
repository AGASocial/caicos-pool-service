# KAN-292 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-292

> Fechas de verificación de precios/features: **2026-12-16** (fuentes enlazadas). Revalidar antes de contratar un vendor de pago.

---

## ADR-001: Proveedor OAuth para el MCP remoto

**Status:** Proposed (recommend accept — Supabase primero; Better Auth fallback gratuito)

### Context

El servidor MCP en `admin.cadenzaops.com/api/mcp` es un **resource server**. Los clientes (Claude, ChatGPT/Codex) exigen OAuth 2.1 + PKCE, discovery, y registro de clientes (CIMD preferido; DCR deprecado pero aún usado). Idealmente RFC 8707 (`resource` → `aud`) y RFC 9728 PRM.

Cadenza ya autentica usuarios con **Supabase Auth** + RLS por `company_id`. Migrar todo el login del portal a otro IdP sería un proyecto aparte.

### Options compared (checked 2026-12-16)

| Proveedor | Precio / free tier (fuentes) | DCR | CIMD | RFC 8707 resource→aud | Encaje Cadenza |
|-----------|------------------------------|-----|------|------------------------|----------------|
| **Supabase Auth OAuth 2.1 Server (beta)** | Sin cargo aparte; cuenta como MAU del plan ([docs OAuth Server](https://supabase.com/docs/guides/auth/oauth-server), actualizado Nov 18 2026) | Sí (`/oauth/clients/register`) | **No** (issue [#2850](https://github.com/supabase/auth/issues/2850), open) | **No** — tokens con `aud: "authenticated"` ([#2610](https://github.com/supabase/auth/issues/2610); suite MCP [#2914](https://github.com/supabase/auth/pull/2914)) | JWT = mismo usuario RLS; mínima fricción |
| **Better Auth** (`@better-auth/mcp` + CIMD) | OSS; infra opcional Starter **$0** / Pro **$20**/mo ([pricing](https://better-auth.com/pricing); [MCP plugin](https://better-auth.com/docs/plugins/mcp)) | Opt-in | Sí (paquete CIMD, profile MCP 2026-07-28) | Sí (resource binding en provider) | AS dentro de Next.js; **no** reemplaza usuarios Supabase sin bridge; buen fallback MCP-only |
| **WorkOS AuthKit / Connect** | AuthKit: **1M MAU free**, luego **$2,500**/mo por M adicional ([pricing](https://workos.com/pricing); [MCP docs](https://workos.com/docs/authkit/mcp)) | Opt-in dashboard | Sí (enable in Connect) | Sí (`aud` = resource indicator) | Excelente spec; coste/complejidad + posible dual-IdP |
| **Stytch Connected Apps** | Primeros **10k MAU**/mo free; usage-based después ([Connected Apps](https://stytch.com/connected-apps)); Twilio acquis. 2025 | Opt-in | Beta | Documentación mixta / no tan clara como WorkOS (reviews 2026) | Vendor extra; bridge a Supabase |
| **Descope** | Free ~**7.5k MAU** + consents; Pro desde ~**$249**/mo ([comparativas Nov 2026](https://agentopsguide.com/mcp-authentication-providers/)) | Sí | Sí | Sí (docs MCP) | Caro relativo; per-tool scopes útiles más adelante |
| **Auth0** | Free ~**25k MAU**; Essentials desde ~**$35**/mo; Resource Parameter Compatibility Profile ([Auth0 MCP](https://auth0.com/ai/docs/mcp/guides/resource-param-compatibility-profile)) | Sí | Sí | Sí (con profile) | Enterprise tax; otro IdP |
| **Clerk** | Hobby free (~**50k** retained users/app en comparativas 2026); Pro ~**$25**/mo | Fallback | Sí | Parcial / en evolución según reviews | Otro IdP de usuarios |
| **Keycloak** | Software libre; coste = infra | Sí | Experimental (`--features=cimd`) | Experimental (`resource-indicators`) | Ops burden alto para el equipo |

### Decision

1. **v1: Supabase OAuth 2.1 Server** como AS (opción A).  
2. **Fallback gratuito documentado: Better Auth MCP plugin** self-hosted en el mismo Next.js **solo si** Claude/ChatGPT bloquean por falta de CIMD/RFC 8707 y Supabase no lo cierra a tiempo — sin migrar passwords del portal en el primer corte (bridge/session exchange a diseñar en ese momento).  
3. No contratar WorkOS/Stytch/Descope/Auth0/Clerk/Keycloak para v1 salvo evidencia de bloqueo de publicación.

### Consequences

- Ships rápido con RLS existente.  
- Hay que vivir con gaps CIMD/aud (ADR-005).  
- Si el fallback Better Auth se activa, hay dos superficies OAuth que mantener hasta consolidar.

---

## ADR-002: Sin MCP Apps UI en v1

**Status:** Proposed (recommend accept)

### Context

ChatGPT Plugins puede montar UI MCP Apps. Añade superficie de diseño, review y seguridad.

### Decision

v1 = tools + texto/datos solamente. MCP Apps UI = fase posterior explícita.

### Consequences

- Menos scope de review OpenAI/Claude.  
- UX rica queda para v1.1+.

---

## ADR-003: Publicar Claude primero

**Status:** Proposed (recommend accept)

### Context

Claude Connectors Directory: plan de pago, Community sin domain verification. OpenAI: identity verification, ZIP, domain challenge, demo account, casos de prueba, video.

### Decision

Claude Community (custom connector → listing) primero; OpenAI después con el mismo endpoint.

### Consequences

- Feedback real de OAuth antes del paquete OpenAI.  
- Un solo MCP sirve ambos.

---

## ADR-004: `get_payroll_summary` solo owner/admin

**Status:** Proposed (recommend accept)

### Context

En el portal, `report.view` incluye `operations` para export de nómina. Exponer totales de pay a un LLM externo aumenta riesgo (prompt leak, shared chats).

### Decision

Tool MCP: **solo** roles `owner` y `admin`. `operations` / `technician` → denegado (audit `denied`).

### Consequences

- Más estricto que `/payroll`.  
- Operations sigue usando el portal para nómina.

---

## ADR-005: Mitigación de audience / `client_id`

**Status:** Proposed (recommend accept)

### Context

Supabase emite `aud: "authenticated"`; no resource-binds al URL MCP ([issue 2610](https://github.com/supabase/auth/issues/2610)). Un JWT de sesión del portal podría confundirse con un token MCP si solo se mira `aud`.

### Decision

En el resource server MCP:

1. Exigir claim **`client_id`** presente y perteneciente a un cliente OAuth conocido (manual allowlist + DCR registrados para MCP).  
2. Validar firma JWKS, `iss` del proyecto, `exp`.  
3. Rechazar tokens de sesión cookie-exchange que no traigan `client_id` de OAuth.  
4. No confiar en `company_id` / filtros enviados por el modelo.  
5. Revisar Custom Access Token Hook cuando esté disponible para endurecer claims.  
6. Si sigue siendo insuficiente para el review de OpenAI/Claude → activar plan B Better Auth (ADR-001).

### Consequences

- Defensa en profundidad sin AS perfecto.  
- Clientes manuales Claude/ChatGPT reducen dependencia de DCR ruidoso.

---

## ADR-006: Un solo endpoint MCP para ambos clientes

**Status:** Proposed (recommend accept)

### Decision

Una URL `https://admin.cadenzaops.com/api/mcp` para Claude y ChatGPT/Codex.

### Consequences

- Un PRM, un consent, un audit.  
- Diferencias solo en client_id / listing metadata.

---

## ADR-007: Apps conectadas en Settings (sin ítem de menú lateral)

**Status:** Proposed (recommend accept)

### Context

Regla UX Cadenza: no nuevos ítems en sidebar salvo justificación SDD.

### Decision

`/settings/connected-apps` vía `SettingsNav`. Consent en `/oauth/consent` fuera del chrome del dashboard. **No** tocar secciones de `Navigation.tsx`.

### Consequences

- Cumple AC-UX-2.  
- Revoke descubrible junto a perfil.

---

## ADR-008: `get_billing_summary` ≠ Stripe Cadenza; v1 = excepciones hasta KAN-205

**Status:** Proposed (recommend accept)

### Context

`cadenza_billing_invoices` es la suscripción SaaS. Facturas a clientes (KAN-205) no existen. Sí existen excepciones de cobro (KAN-159).

### Decision

Tool resume gaps/excepciones de facturación al cliente. Prohibido leer `/api/billing/invoices` o tablas Stripe Cadenza. Evolucionar cuando KAN-205 shippee.

### Consequences

- Semántica «pending/overdue» documentada como gaps, no AR ledger.  
- Evita confusión con Plan y suscripción.

---

## ADR-009: Tabla de auditoría MCP separada del ops agent

**Status:** Proposed (recommend accept)

### Decision

`cadenza_mcp_tool_calls` (SQL en `plan.md`, sin aplicar). No reutilizar `cadenza_ops_agent_tool_calls` (otro canal, otro threat model).

### Consequences

- Migración pequeña requiere OK Gabriel.  
- Retención/políticas independientes.
