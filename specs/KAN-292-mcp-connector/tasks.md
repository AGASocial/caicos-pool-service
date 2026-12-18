# KAN-292 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-292

## Planning (esta rama — docs only)

- [x] 1.1 SDD `specs/KAN-292-mcp-connector/{spec,plan,decisions,tasks}.md`
- [x] 1.2 OpenSpec change `openspec/changes/kan-292-mcp-connector/`
- [x] 1.3 **Gabriel** aprueba SDD + OpenSpec (bloquea código)

## Gabriel — settings / publicación (manual; no automatizar)

- [ ] G.1 Aprobar habilitar **Supabase OAuth 2.1 Server + DCR** en proyecto compartido (ref. en Jira; no secrets en repo)
- [ ] G.2 Registrar clientes OAuth manuales (Claude redirect `https://claude.ai/api/mcp/auth_callback`; ChatGPT «provided» si aplica)
- [ ] G.3 Plan Claude de pago + acceso `claude.ai/directory/manage`
- [ ] G.4 Verificación de identidad OpenAI
- [ ] G.5 Aprobar texto privacy (terceros OpenAI/Anthropic) en `privacy.html` / revisar `terms.html`
- [ ] G.6 Submit Claude Community (Verified opcional)
- [ ] G.7 Submit OpenAI (ZIP plugin + `mcp.json`, challenge, demo video, 5+/3− cases, demo sin MFA)
- [ ] G.8 Aprobar y aplicar migración `cadenza_mcp_tool_calls` (SQL en `plan.md`) cuando el PR de producto lo pida

## Implementation (después de 1.3 — otra rama de producto)

- [x] 2.1 Dependencias `mcp-handler@2` + `@modelcontextprotocol/server@2` (AC-1, AC-9)
- [x] 2.2 Ruta `/api/mcp` Streamable HTTP + registry de tools v1 (AC-1, AC-9)
- [x] 2.3 `/.well-known/oauth-protected-resource` (RFC 9728) (AC-8)
- [x] 2.4 Validación JWT (JWKS, iss, exp, `client_id`) + rechazo sin OAuth client (AC-3, ADR-005)
- [x] 2.5 Consent UI `/oauth/consent` en/es (AC-UX-1, AC-UX-3, AC-UX-5)
- [x] 2.6 Settings `/settings/connected-apps` + revoke; **sin** cambio de menú lateral (AC-UX-2)
- [x] 2.7 Tools: `list_jobs`, `get_route`, `search_customers`, `get_customer`, `list_technicians`, `get_service_reports` con RLS user JWT (AC-1, AC-3, AC-5)
- [x] 2.8 `get_payroll_summary` owner/admin only (AC-4)
- [x] 2.9 `get_billing_summary` vía excepciones; nunca Stripe Cadenza (AC-1, ADR-008)
- [x] 2.10 Strip `gate_code` / secretos de todos los serializers (AC-5)
- [x] 2.11 Rate limit por usuario (AC-7)
- [x] 2.12 Audit inserts (tras G.8) (AC-6)
- [x] 2.13 `/.well-known/openai-apps-challenge` cuando G.7 (AC-8)
- [x] 2.14 Tests unitarios tools + role matrix + no gate_code (AC-4, AC-5, AC-9)
- [ ] 2.15 Cross-tenant RLS con dos QA tenants (AC-3)
- [ ] 2.16 MCP Inspector + Claude custom connector E2E en Development (AC-1, AC-2)
- [ ] 2.17 Screenshots 1280/375 consent + connected apps (AC-UX-3)
- [ ] 2.18 As-built + OpenSpec archive tras merge del PR de producto

## Trazabilidad AC → tarea

| AC | Tareas |
|----|--------|
| AC-1 | 2.1, 2.2, 2.7, 2.9, 2.16 |
| AC-2 | 2.16, G.3 |
| AC-3 | 2.4, 2.7, 2.15 |
| AC-4 | 2.8, 2.14 |
| AC-5 | 2.10, 2.14 |
| AC-6 | 2.12, G.8 |
| AC-7 | 2.11 |
| AC-8 | 2.3, 2.13, G.7 |
| AC-9 | 2.1, 2.2, 2.14 |
| AC-UX-* | 2.5, 2.6, 2.17 |
