# KAN-292 — Conector MCP de Cadenza para ChatGPT y Claude (v1 solo lectura)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-292 |
| **Epic** | AI / integraciones externas |
| **Related** | [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) ops agent; [KAN-203](https://agasocial.atlassian.net/browse/KAN-203) AI Gateway; [KAN-291](https://agasocial.atlassian.net/browse/KAN-291) queries precisas; [KAN-158](https://agasocial.atlassian.net/browse/KAN-158) nómina; [KAN-159](https://agasocial.atlassian.net/browse/KAN-159) excepciones de facturación; [KAN-205](https://agasocial.atlassian.net/browse/KAN-205) facturación al cliente (aún no); [KAN-212](https://agasocial.atlassian.net/browse/KAN-212) / [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) UX/nav |
| **Status** | Shipped — product on `main`; migration `cadenza_mcp_tool_calls` applied |
| **PR** | https://github.com/AGASocial/caicos-pool-service/pull/155 |
| **OpenSpec** | archived → `openspec/specs/mcp-connector` |

> Privacy: no customer or staff data. No secrets. Demo/QA tenants only by generic name (p. ej. «QA Sim Pools»).  
> Esta rama **no** añade app code, **no** aplica migraciones, **no** escribe en BD compartida ni cambia settings de producción.

## Inventario (repo actual)

| Pieza | Hoy | Hueco para MCP |
|-------|-----|----------------|
| **Endpoint MCP** | No existe `/api/mcp` | Crear ruta Next.js con `mcp-handler` (Streamable HTTP) en `admin-portal` |
| **OAuth AS** | Auth de sesión cookie/JWT de Supabase para el portal; **OAuth 2.1 Server** del proyecto aún no habilitado en Dashboard | Habilitar AS (Gabriel) + página de consentimiento en portal + PRM RFC 9728 |
| **PRM** | No hay `/.well-known/oauth-protected-resource` | Publicar metadata apuntando al AS de Supabase |
| **Tools lectura (interno)** | Ops agent: `get_todays_jobs`, `get_incomplete_visits`, `get_open_issues`, `get_report_deliveries`, `get_dashboard_summary` en `admin-portal/src/lib/ops-agent/tools.ts` vía JWT + RLS | MCP v1 necesita un set distinto orientado a dueño/admin en ChatGPT/Claude (ver tools abajo); reutilizar helpers (`jobs-list`, payroll, routes, properties, billing-exceptions, service_reports) |
| **Audit log agent** | `cadenza_ops_agent_tool_calls` (+ conversations/messages) | Tabla **nueva** de auditoría MCP (SQL solo en `plan.md`, sin aplicar) o extensión documentada; no mezclar conversaciones del Sheet con llamadas MCP |
| **Nómina** | `GET /api/reports/jobs/payroll` + `/payroll`; entitlement `report.view` (owner/admin/operations) | Tool `get_payroll_summary` **solo owner/admin** (más estricto que el portal) |
| **Facturación SaaS Cadenza** | `cadenza_billing_invoices` + `/api/billing/invoices` + `/billing` (Stripe suscripción Cadenza) | **Prohibido** en tools MCP v1 |
| **Facturación al cliente** | KAN-205 no shippeado; hoy hay excepciones `GET /api/reports/billing-exceptions` | `get_billing_summary` v1 = resumen de excepciones / gaps de cobro; **no** invoices Stripe Cadenza. Cuando exista KAN-205, evolucionar a pending/overdue reales |
| **Códigos de acceso** | `cadenza_properties.gate_code` en APIs/UI de propiedades | **Nunca** en outputs MCP |
| **Menú** | `Navigation.tsx` + `SettingsNav` (perfil, preferencias, plantillas, reportes cliente, papelera) | Consent en `/oauth/consent` (fuera del menú); apps conectadas en **Settings** sub-nav — **sin** ítem nuevo en sidebar principal |

## Problema

El dueño/admin de una empresa de piscinas quiere preguntar por el negocio (trabajos de hoy, ruta de un técnico, clientes, nómina, huecos de facturación, reportes) desde **ChatGPT** (Plugins / directorio compartido con Codex; MCP + UI opcional MCP Apps) o **Claude** (Connectors Directory) **sin abrir** el admin portal. Hoy solo existe el copiloto interno «Preguntar a Cadenza» (KAN-202), atado a la sesión del portal.

## Scope

### In scope (v1 solo lectura)

- Un **servidor MCP remoto** único para Claude y ChatGPT/Codex en `https://admin.cadenzaops.com/api/mcp` (ruta App Router + `mcp-handler`, Streamable HTTP).
- Spec MCP objetivo **2026-07-28**, con compatibilidad hacia atrás vía el fallback del handler/SDK.
- Autenticación OAuth 2.1 (opción A recomendada: Supabase Auth OAuth Server) con PKCE, consentimiento, revoke, y validación JWT (JWKS / iss / exp / `client_id`).
- RFC 9728 Protected Resource Metadata en `/.well-known/oauth-protected-resource`.
- Tools de solo lectura listadas abajo; cada una con `title`, `readOnlyHint=true`, `destructiveHint=false`, `openWorldHint` explícito; nombres ≤64 caracteres.
- Tenant y rol **siempre** desde el token (JWT); consultas con cliente Supabase del usuario (**nunca** service role).
- Rate limit por usuario; auditoría de llamadas; outputs = datos (no instrucciones); sin `gate_code` ni secretos.
- Plan de publicación: Claude primero, luego OpenAI.
- Specs + OpenSpec + SQL de auditoría **documentado** (no aplicado).

### Non-goals (v1)

- Escrituras (crear/actualizar cliente, asignar ruta, reprogramar/crear visita) — **v2**, con preview+confirm y `destructiveHint=true` en mutaciones.
- MCP Apps UI embebida en ChatGPT/Claude.
- Stripe / cargos / cambios de plan o suscripción Cadenza.
- Emails o SMS a clientes.
- Ítems nuevos en el menú lateral del admin portal (`Navigation.tsx`).
- Aplicar migraciones o togglear OAuth Server / DCR / Vercel desde esta rama de docs.
- Sustituir o apagar el ops agent interno (KAN-202); conviven.

## Análisis UX previo

### Usuario y momento

- **Quién:** `owner` / `admin` (y, según tool, `operations` para tools operativas no-nómina). Ya tienen cuenta Cadenza.
- **Momento:** desde ChatGPT o Claude, fuera del portal, preguntando por el estado del negocio.
- **No es para:** técnicos como audiencia primaria del conector publicado; clientes finales; demos con MFA en la cuenta de review de OpenAI.

### Job story

Cuando estoy en ChatGPT o Claude y necesito saber qué pasa hoy en la empresa, quiero conectar Cadenza una vez (consentimiento claro) y preguntar en lenguaje natural, para obtener datos reales de mi tenant sin abrir el admin portal ni pegar capturas.

### Flujo (connect → consent → ask)

1. Usuario en Claude (o ChatGPT) añade el conector / plugin Cadenza (URL MCP + OAuth).
2. El cliente descubre PRM → AS; registra cliente (DCR o cliente manual) y abre autorización con PKCE.
3. Usuario inicia sesión en Cadenza (si no hay sesión) y ve **`/oauth/consent`**: nombre/dominio del cliente, scopes, Aprobar / Denegar.
4. Tras aprobar, vuelve al asistente; el MCP recibe Bearer JWT.
5. Pregunta p. ej. «¿qué trabajos pendientes hay hoy?» → tool `list_jobs` → respuesta con datos (sin códigos de acceso).
6. Más tarde puede abrir **Configuración → Aplicaciones conectadas** / **Connected apps**, ver el cliente y **Revocar**.

### Dónde vive en la navegación

- **Consent:** ruta `/oauth/consent` (flujo OAuth; no aparece en sidebar).
- **Apps conectadas / revoke:** subpágina de **Configuración / Settings** — p. ej. `/settings/connected-apps` — entrada en `SettingsNav` (junto a Perfil / Preferencias).  
  - [x] **No agrega ítem al menú lateral** (`Navigation.tsx` sin cambios de sección). Justificación: Settings ya agrupa preferencias personales; «aplicaciones OAuth» es setting de usuario, no una séptima sección operativa.
- El uso diario ocurre **fuera** del portal (ChatGPT/Claude).

### Wireframe (texto)

Consent (1280 / 375 — misma columna):

```
Cadenza — Autorizar acceso
──────────────────────────
[logo Claude / ChatGPT]
«Claude» (claude.ai) solicita acceso de solo lectura
a los datos de tu empresa en Cadenza.

Scopes:
  • Leer trabajos, rutas y reportes
  • Leer clientes (sin códigos de acceso)
  • (si owner/admin) Resúmenes de nómina

[ Denegar ]     [ Aprobar ]
```

Settings → Connected apps:

```
Configuración
  Perfil | Preferencias | … | Aplicaciones conectadas

Aplicaciones conectadas
  Claude — conectada el 2026-04-02 — [ Revocar ]
  ChatGPT — conectada el 2026-04-05 — [ Revocar ]

(vacío) Aún no hay aplicaciones conectadas.
```

### Empty / loading / error

| Estado | Consent | Connected apps | Respuesta en el asistente |
|--------|---------|----------------|---------------------------|
| **Empty** | N/A | Mensaje «aún no hay apps» | Tool con `total_count: 0` → el modelo dice que no hay datos |
| **Loading** | Spinner breve al resolver cliente OAuth | Skeleton de lista | El cliente MCP muestra thinking; sin inventar datos |
| **Error auth** | Mensaje denegado / sesión requerida | Error al revocar + reintento | 401 → reconectar |
| **Error tool / rate limit** | — | — | Error claro; no filtrar a otro tenant |
| **Success** | Redirect al cliente | Lista con revoke | Datos estructurados (JSON/texto) sin instrucciones al modelo |

### Copy (en / es)

| Key / superficie | en | es |
|------------------|----|----|
| Consent title | Authorize access | Autorizar acceso |
| Consent approve | Approve | Aprobar |
| Consent deny | Deny | Denegar |
| Connected apps nav | Connected apps | Aplicaciones conectadas |
| Connected empty | No connected apps yet. | Aún no hay aplicaciones conectadas. |
| Revoke | Revoke | Revocar |
| Scope read label | Read-only company data (no access codes) | Datos de la empresa en solo lectura (sin códigos de acceso) |

### ¿Lo puede hacer el agente de operaciones?

**Later / no en v1 del Sheet.** El MCP es un canal distinto (ChatGPT/Claude). El ops agent interno sigue en el header. No reutilizar tools MCP como ítems de menú.

### Criterios UX

- [ ] **AC-UX-1:** Flujo connect → consent → ask documentado e implementable; consent en `/oauth/consent`.
- [ ] **AC-UX-2:** Apps conectadas viven en Settings sub-nav; **sin** ítem nuevo en el menú lateral.
- [ ] **AC-UX-3:** Wireframes de consent y connected apps coinciden con lo shippeado (1280 y 375).
- [ ] **AC-UX-4:** Empty / loading / error / success especificados arriba.
- [ ] **AC-UX-5:** Copy en/es para consent, scopes y revoke; WCAG AA y teclado en páginas del portal.

## Requirements

1. **Endpoint:** `POST`/`GET` (según handler) en `/api/mcp` con `mcp-handler` @2 + Streamable HTTP; URL pública `https://admin.cadenzaops.com/api/mcp`.
2. **PRM:** `/.well-known/oauth-protected-resource` con `authorization_servers` apuntando al AS de Supabase del proyecto.
3. **Auth:** OAuth 2.1 + PKCE; aceptar solo tokens con `client_id` de flujo OAuth; validar firma (JWKS), `iss`, `exp`; mitigações de audiencia (ver decisions).
4. **Consent + revoke:** UI de consentimiento y lista de apps conectadas sin nuevo ítem de sidebar.
5. **RLS:** cada tool usa el JWT del usuario; `company_id` del perfil/token, **nunca** parámetro del modelo.
6. **Audit:** cada llamada registra user, company, tool, resultado (ok/error); tabla nueva si hace falta (SQL en `plan.md` solo).
7. **Rate limit** por `user_id` (umbral en config; 429 al exceder).
8. **Safety:** outputs son datos; descripciones de tools advierten prompt-injection; **excluir** `gate_code` y secretos.
9. **Tools v1** (solo lectura) — ver tabla.
10. **Publicación:** Claude Community primero; OpenAI después (ver plan).
11. **Privacy:** actualizar política mencionando asistentes AI de terceros (OpenAI, Anthropic) — **aprobación Gabriel**.

### Tools v1 (mapa a tablas / código)

| Tool | title (en) | openWorldHint | Fuente en repo | Notas |
|------|------------|---------------|----------------|-------|
| `list_jobs` | List jobs | false | `cadenza_service_jobs` + joins; helpers `jobs-list.ts` / ops-agent | Filtros today / tomorrow / pending (y rango acotado); `total_count` + sample + `truncated` |
| `get_route` | Get technician route | false | `cadenza_routes`, `cadenza_route_stops`, jobs del día; APIs `/api/routes` | Input: technician + date; tenant del token |
| `search_customers` | Search customers | false | `cadenza_properties` (customer_name, address, …) | Sin `gate_code`; ilike acotado |
| `get_customer` | Get customer | false | `cadenza_properties` + jobs/reports recientes | Sin `gate_code` |
| `list_technicians` | List technicians | false | `cadenza_profiles` vía patrón `GET /api/team` | Roles activos de la empresa |
| `get_payroll_summary` | Payroll summary | false | Misma lógica que `GET /api/reports/jobs/payroll` + `payroll-export` | **Solo `owner` / `admin`**; operations/technician → 403 tool |
| `get_billing_summary` | Billing summary | false | v1: agregados de `billing-exceptions` / helpers KAN-159; **no** `cadenza_billing_invoices` | «Pending/overdue» = gaps de cobro / excepciones hasta KAN-205 |
| `get_service_reports` | Service reports | false | `cadenza_service_reports` (+ job/property) | Solo lectura; sin PII innecesaria de terceros |

Hints comunes: `readOnlyHint=true`, `destructiveHint=false`. Separar mentalmente read vs write (writes = v2, otros nombres).

## Acceptance criteria → tests

| AC | Criterio | Test |
|----|----------|------|
| **AC-1** | MCP Inspector puede listar y llamar tools de solo lectura contra Development | Manual / script Inspector |
| **AC-2** | Claude custom connector completa OAuth + una pregunta de trabajos | Manual Claude |
| **AC-3** | Token de tenant A no ve datos de tenant B en ninguna tool | Test RLS cross-tenant (2 QA tenants) |
| **AC-4** | `get_payroll_summary` solo owner/admin | Unit/integration role matrix |
| **AC-5** | Ningún output incluye `gate_code` | Unit assert + fixture |
| **AC-6** | Llamadas quedan en audit log (user, company, tool, status) | Integration |
| **AC-7** | Rate limit por usuario responde error controlado | Unit/integration |
| **AC-8** | PRM y challenge OpenAI (cuando toque) sirven en el dominio admin | Route smoke |
| **AC-9** | Tools marcan readOnly/destructive/openWorld según spec | Unit registry |
| **AC-UX-1…5** | Ver Análisis UX | Screenshots 1280/375 consent + settings |

## Edge cases

- DCR rate limit ~10/h por IP compartida (claude.ai / chatgpt.com): preferir clientes manuales / «provided» cuando se pueda.
- Token sin `client_id` (sesión portal / otro flujo): rechazar en MCP.
- `aud: "authenticated"` (Supabase hoy): ver ADR audiencia; no inventar resource-bound aud hasta que el AS lo soporte o se migre a Better Auth.
- Modelo pide `company_id`: ignorar; usar token.
- KAN-205 ausente: `get_billing_summary` documenta semántica de excepciones, no invoices Stripe.
- Cuenta demo OpenAI: sin MFA; tenant QA sintético únicamente.

## Preguntas abiertas (con recomendación)

1. **¿Habilitar OAuth Server + DCR ya en el proyecto compartido `ejhrfnauifgvopshnnuv`?**  
   **Recomendación:** Sí, tras aprobar este SDD; solo Gabriel en Dashboard. Empezar con clientes manuales Claude/ChatGPT + DCR como fallback.

2. **¿Consent custom en admin-portal vs UI hosted Supabase?**  
   **Recomendación:** Consent custom `/oauth/consent` en el portal (control de copy en/es y scopes Cadenza).

3. **¿Tabla nueva `cadenza_mcp_tool_calls` vs reusar ops-agent logs?**  
   **Recomendación:** Tabla nueva (canal distinto, sin conversation_id del Sheet). SQL en `plan.md` sin aplicar hasta OK Gabriel.

4. **¿`get_billing_summary` espera invoices de cliente (KAN-205) ya?**  
   **Recomendación:** v1 = resumen de excepciones de facturación (KAN-159); renombrar semántica en descripción de la tool; migrar a invoices cuando KAN-205 exista. Nunca Stripe Cadenza.

5. **¿Payroll tool para `operations` como en el portal?**  
   **Recomendación:** No — solo owner/admin (ADR).

6. **¿MCP Apps UI en el mismo release?**  
   **Recomendación:** No en v1 (ADR).

7. **¿Publicar Claude y OpenAI en paralelo?**  
   **Recomendación:** Claude primero (menos fricción de verificación); OpenAI después con paquete de review.

8. **¿Rate limit numérico exacto?**  
   **Recomendación:** Empezar ~60 llamadas tool / usuario / minuto (configurable por env); ajustar tras Inspector.

9. **¿Actualizar privacy.html antes del submit OpenAI?**  
   **Recomendación:** Sí; copy que mencione OpenAI/Anthropic como procesadores al usar el conector — Gabriel aprueba texto.

10. **¿Fallback Better Auth si Supabase no cierra CIMD / RFC 8707 a tiempo?**  
    **Recomendación:** Mantener Better Auth como plan B documentado (OSS, CIMD + resource binding); no migrar auth de usuarios del portal en v1.

## Pasos manuales de Gabriel

1. Aprobar este SDD (+ OpenSpec).
2. Aprobar y habilitar **Supabase OAuth 2.1 Server + DCR** en el proyecto compartido (ref. id en Jira / runbook interno; no pegar secrets).
3. Verificación de identidad OpenAI (cuando toque publicar).
4. Plan Claude de pago para directory/manage.
5. Enviar formularios Claude Community (y Verified opcional) / OpenAI plugin ZIP + challenge.
6. Demo video + 5 casos positivos / 3 negativos; cuenta demo sin MFA (QA Sim Pools).
7. Aprobar update de `privacy.html` / `terms.html` (URLs: `https://www.cadenzaops.com/privacy.html`, `/terms.html`).

## As built

Shipped in PR https://github.com/AGASocial/caicos-pool-service/pull/155 (squash `de039b0`); released to main via https://github.com/AGASocial/caicos-pool-service/pull/159 (merge `3c7efe9`). Jira: https://agasocial.atlassian.net/browse/KAN-292.

- MCP Streamable HTTP at `/api/mcp` (`mcp-handler` + `withMcpAuth`); production URL `https://admin.cadenzaops.com/api/mcp`.
- RFC 9728 metadata at `/.well-known/oauth-protected-resource` pointing at the Supabase Auth issuer.
- Consent UI at `/oauth/consent`; connected apps at Settings → Aplicaciones conectadas (no new sidebar item).
- Tools v1 (read-only): `list_jobs`, `get_route`, `search_customers`, `get_customer`, `list_technicians`, `get_payroll_summary` (owner/admin only), `get_billing_summary`, `get_service_reports`.
- JWT validated via JWKS / iss / exp / `client_id`; tenant and role from the token; user-scoped Supabase client (no service role on tool queries).
- `gate_code` stripped from outputs; rate limit `MCP_RATE_LIMIT_PER_MINUTE` (default 60).
- Audit table `cadenza_mcp_tool_calls` applied on the shared DB before release (`supabase/migrations/20261217180000_cadenza_mcp_tool_calls.sql` + rollback). Audit insert is a no-op if the table is missing.
- `/api/mcp` is write-allowlisted so Free-plan read-only companies can still call the read-only connector.
- Admin lockfile regenerated so `npm ci` installs `@swc/helpers@0.5.24` together with KAN-293.
- OpenSpec archived → `openspec/specs/mcp-connector`.
- Supabase OAuth 2.1 Server / DCR, Claude and ChatGPT directory listings, privacy copy, and OpenAI challenge remain Gabriel-owned production settings.
