# Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-292  
Histórico: `specs/KAN-292-mcp-connector/tasks.md`

## 1. Planning

- [x] 1.1 SDD histórico `specs/KAN-292-mcp-connector/`
- [x] 1.2 OpenSpec change `kan-292-mcp-connector`
- [x] 1.3 Gabriel aprueba proposal/design/specs antes de código

## 2. Gabriel (Dashboard / publicación)

- [ ] 2.1 Habilitar Supabase OAuth 2.1 Server + DCR en proyecto compartido (OK explícito)
- [ ] 2.2 Clientes OAuth manuales Claude / ChatGPT
- [ ] 2.3 Plan Claude + directory; identity OpenAI cuando toque
- [ ] 2.4 Aprobar privacy update (OpenAI/Anthropic)
- [ ] 2.5 Aprobar/aplicar migración `cadenza_mcp_tool_calls` cuando el PR de producto lo requiera

## 3. Implementation (post-aprobación; otra rama)

- [x] 3.1 Ruta `/api/mcp` + registry tools v1 con hints (scenarios: Endpoint, Tools v1)
- [x] 3.2 PRM `/.well-known/oauth-protected-resource` (scenario Discovery)
- [x] 3.3 Validación JWT + `client_id`; tenant solo del token (scenarios Tokens / Cross-tenant)
- [x] 3.4 Consent + Settings connected-apps sin menú lateral (scenarios OAuth UI)
- [x] 3.5 Implementar tools mapeadas a helpers/tablas; strip `gate_code` (scenarios list_jobs, gate_code, billing)
- [x] 3.6 Payroll owner/admin only (scenarios Operations denegado / Owner permitido)
- [x] 3.7 Audit + rate limit (scenarios Auditoría / Rate limit)
- [ ] 3.8 Tests: Inspector, Claude custom, RLS 2 QA tenants, unit hints/roles/gate_code (unit done; E2E awaits OAuth Server + QA tenants)
- [ ] 3.9 Screenshots 1280/375 consent + connected apps
- [ ] 3.10 Publicación Claude luego OpenAI; archive OpenSpec tras merge
