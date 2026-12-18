# Design: KAN-292 — MCP connector v1 (solo lectura)

Jira: https://agasocial.atlassian.net/browse/KAN-292  
Histórico: `specs/KAN-292-mcp-connector/`

> Gabriel aprueba antes de implementar. Sin migraciones aplicadas ni cambios Dashboard en el trabajo de docs.

## UX analysis

### Usuario y momento

Owner/admin (y operations en tools no-nómina) desde ChatGPT o Claude, fuera del portal.

### Job story

Cuando quiero el estado del negocio sin abrir Cadenza, conecto el conector una vez, doy consentimiento, y pregunto en el asistente.

### Flujo

1. Añadir conector (URL MCP).  
2. OAuth PKCE → login Cadenza → `/oauth/consent` (aprobar/denegar).  
3. Preguntas → tools → datos.  
4. Revoke en Settings → Aplicaciones conectadas.

### Navegación

- Consent: `/oauth/consent` (fuera del menú).  
- Connected apps: `/settings/connected-apps` en `SettingsNav`.  
- **No** nuevo ítem en `Navigation.tsx`.

### Wireframe (consent)

```
Cadenza — Autorizar acceso
Cliente: Claude (claude.ai)
Scopes: solo lectura (sin códigos de acceso)
[ Denegar ]  [ Aprobar ]
```

### Estados

| Estado | Comportamiento |
|--------|----------------|
| Empty apps | Copy «aún no hay aplicaciones» |
| Loading consent | Spinner al resolver cliente |
| Error auth | Mensaje + denegar / re-login |
| Rate limit | Error controlado al modelo |
| Success | Datos; sin instrucciones ni gate_code |

### Copy en/es

Ver tabla en `specs/KAN-292-mcp-connector/spec.md` (Authorize / Autorizar, Approve / Aprobar, Connected apps / Aplicaciones conectadas, Revoke / Revocar).

## Decisions (ADR)

Ver `specs/KAN-292-mcp-connector/decisions.md` completo. Resumen:

| ADR | Decisión |
|-----|----------|
| OAuth provider | **Supabase** primero; **Better Auth** fallback OSS; no WorkOS/etc. en v1 |
| MCP Apps UI | No en v1 |
| Publish order | Claude primero |
| Payroll tool | Solo owner/admin |
| Audience | Exigir `client_id` OAuth + JWKS/iss/exp |
| Nav | Settings sub-page; no sidebar item |
| Billing tool | Excepciones KAN-159; nunca Stripe Cadenza |
| Audit | Tabla `cadenza_mcp_tool_calls` separada |

## Architecture

- Resource: `https://admin.cadenzaops.com/api/mcp` (`mcp-handler` v2, Streamable HTTP).  
- AS: Supabase OAuth 2.1 (PKCE, DCR + clientes manuales Claude/ChatGPT).  
- PRM: `/.well-known/oauth-protected-resource`.  
- Cada tool: cliente Supabase con JWT del usuario; `company_id` del token; helpers existentes (`jobs-list`, routes, properties, team, payroll-export, billing-exceptions, service_reports).  
- Lists: `total_count` + sample ≤25 + `truncated` (espíritu KAN-291).

## Tools v1

`list_jobs`, `get_route`, `search_customers`, `get_customer`, `list_technicians`, `get_payroll_summary`, `get_billing_summary`, `get_service_reports` — todas `readOnlyHint=true`, `destructiveHint=false`, `openWorldHint` explícito.

## Migration / rollback

SQL forward + rollback en `specs/KAN-292-mcp-connector/plan.md` bajo **REQUIERE APROBACIÓN DE GABRIEL**. Rollback producto: deshabilitar ruta MCP, revocar clientes OAuth, retirar listings.

## Archive

- PR: https://github.com/AGASocial/caicos-pool-service/pull/155
- Release: https://github.com/AGASocial/caicos-pool-service/pull/159
- Jira: https://agasocial.atlassian.net/browse/KAN-292
- Differed from plan: `cadenza_mcp_tool_calls` was applied on the shared DB before release. Supabase OAuth 2.1 Server / DCR, directory publication, and privacy updates remain Gabriel-owned.

## Risks

- Gaps Supabase (CIMD, RFC 8707) → mitigación `client_id` + plan B Better Auth.  
- DCR rate limit ~10/h/IP → clientes manuales.  
- Prompt injection → outputs = datos; strip gate_code.
