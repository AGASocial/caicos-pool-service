# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-292  
Related: [KAN-202](https://agasocial.atlassian.net/browse/KAN-202), [KAN-203](https://agasocial.atlassian.net/browse/KAN-203), [KAN-291](https://agasocial.atlassian.net/browse/KAN-291), [KAN-158](https://agasocial.atlassian.net/browse/KAN-158), [KAN-159](https://agasocial.atlassian.net/browse/KAN-159), [KAN-205](https://agasocial.atlassian.net/browse/KAN-205)

**Status:** Spec only — Gabriel aprueba antes de cualquier implementación. Histórico: `specs/KAN-292-mcp-connector/`.

## Why

El dueño/admin quiere preguntar por el negocio desde ChatGPT (Plugins / directorio con Codex; MCP) o Claude (Connectors) sin abrir el admin portal. Hoy solo existe el copiloto interno «Preguntar a Cadenza» (sesión del portal). Hace falta un **servidor MCP remoto de solo lectura** con OAuth, un endpoint compartido y tools alineadas al schema real.

## What Changes

- Endpoint `https://admin.cadenzaops.com/api/mcp` (Next.js + `mcp-handler`, Streamable HTTP, MCP 2026-07-28 + compat).
- RFC 9728 `/.well-known/oauth-protected-resource` → Supabase OAuth 2.1 Server (recomendado).
- Consent `/oauth/consent` + «Aplicaciones conectadas» en Settings (**sin** ítem nuevo en menú lateral).
- Ocho tools read-only con hints MCP; JWT usuario + RLS; audit + rate limit; sin `gate_code`.
- Plan de publicación Claude → OpenAI; privacy update (terceros AI).
- SQL de `cadenza_mcp_tool_calls` documentado — **no aplicar** hasta OK Gabriel.

### Non-goals

- Escrituras / MCP Apps UI / Stripe Cadenza / emails-SMS / migraciones aplicadas / toggles Dashboard desde esta rama de docs.
- Sustituir el ops agent interno.

### Cost / migration

- **Migración:** audit log MCP (SQL en diseño histórico) — requiere aprobación Gabriel. OAuth Server = setting Dashboard (Gabriel).
- **Coste mensual:** $0 incremental con Supabase OAuth (MAU existentes). Fallback Better Auth OSS si hace falta.

## Capabilities

### New Capabilities

- `mcp-connector`: Servidor MCP remoto de solo lectura para ChatGPT/Claude — OAuth, PRM, tools tenant-scoped, audit, publicación.

### Modified Capabilities

- _(none)_

## Impact

- Futuro: `admin-portal` rutas `/api/mcp`, well-known, oauth consent, settings connected-apps, lib MCP tools.
- Supabase Auth OAuth Server (Gabriel).
- Listings Claude / OpenAI.
- No mobile.
