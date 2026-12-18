# mcp-connector Specification

## Purpose
Define el conector MCP remoto de solo lectura de Cadenza para ChatGPT y Claude: OAuth, discovery, tools tenant-scoped con RLS, auditoría y límites de seguridad.

## Requirements

### Requirement: Endpoint MCP Streamable HTTP único

El sistema SHALL exponer un servidor MCP remoto en la URL pública del admin portal en la ruta `/api/mcp`, usable por Claude y ChatGPT/Codex, con transporte Streamable HTTP orientado a la especificación MCP 2026-07-28 y compatibilidad hacia atrás según el handler adoptado.

#### Scenario: Cliente lista tools
- **WHEN** un cliente MCP autenticado solicita la lista de tools en `/api/mcp`
- **THEN** el servidor responde con el registro v1 de tools de solo lectura (nombres ≤64 caracteres)

#### Scenario: Misma URL para ambos asistentes
- **WHEN** Claude y ChatGPT se configuran con la misma URL de recurso MCP de producción
- **THEN** ambos obtienen el mismo conjunto de tools y el mismo recurso protegido

### Requirement: Protected Resource Metadata RFC 9728

El sistema SHALL publicar metadata RFC 9728 en `/.well-known/oauth-protected-resource` que identifique el recurso MCP y apunte a los authorization servers configurados.

#### Scenario: Discovery sin autenticación
- **WHEN** un cliente no autenticado GET `/.well-known/oauth-protected-resource`
- **THEN** la respuesta incluye el identificador del recurso MCP y la(s) URL(s) del authorization server

### Requirement: OAuth con consentimiento y revocación

El sistema SHALL autenticar llamadas MCP mediante OAuth 2.1 con PKCE, mostrar una página de consentimiento en el admin portal, y permitir al usuario ver y revocar aplicaciones conectadas desde Configuración sin añadir un ítem al menú lateral.

#### Scenario: Usuario aprueba consentimiento
- **WHEN** el usuario autenticado aprueba en `/oauth/consent` un cliente OAuth conocido
- **THEN** el flujo completa y el cliente puede obtener tokens para el recurso MCP

#### Scenario: Usuario revoca app conectada
- **WHEN** el usuario abre Aplicaciones conectadas en Settings y revoca un cliente
- **THEN** tokens posteriores de ese cliente son rechazados en `/api/mcp`

#### Scenario: Sin ítem de menú lateral
- **WHEN** se implementa la UI de apps conectadas
- **THEN** `Navigation.tsx` no gana una sección o ítem nuevo; la entrada vive en Settings

### Requirement: Tokens OAuth validados; tenant desde el token

El resource server MCP SHALL validar la firma JWT (JWKS), `iss` y `exp`, SHALL exigir un `client_id` de cliente OAuth, y SHALL derivar `company_id` y rol del usuario autenticado — nunca de un parámetro suministrado por el modelo.

#### Scenario: Token sin client_id OAuth
- **WHEN** una petición a `/api/mcp` presenta un Bearer sin `client_id` de cliente OAuth
- **THEN** el servidor responde 401/403 y no ejecuta tools

#### Scenario: Modelo envía company_id ajeno
- **WHEN** una tool recibe un argumento que intenta seleccionar otra empresa
- **THEN** la consulta permanece acotada al `company_id` del token y no filtra datos de otro tenant

#### Scenario: Cross-tenant
- **WHEN** un usuario del tenant A llama cualquier tool
- **THEN** ninguna fila del tenant B aparece en el resultado (verificado con dos tenants QA)

### Requirement: Tools v1 solo lectura con hints

El sistema SHALL registrar exactamente las tools v1 de solo lectura (`list_jobs`, `get_route`, `search_customers`, `get_customer`, `list_technicians`, `get_payroll_summary`, `get_billing_summary`, `get_service_reports`), cada una con `title`, `readOnlyHint=true`, `destructiveHint=false` y `openWorldHint` explícito.

#### Scenario: Registry hints
- **WHEN** se inspecciona el metadata de cada tool v1
- **THEN** `readOnlyHint` es true, `destructiveHint` es false y `openWorldHint` está definido

#### Scenario: list_jobs hoy/mañana/pending
- **WHEN** el cliente llama `list_jobs` con filtro de hoy, mañana o pending
- **THEN** el resultado refleja `cadenza_service_jobs` del tenant vía JWT+RLS e incluye `total_count` (y `truncated` si aplica)

### Requirement: Payroll tool restringida a owner/admin

`get_payroll_summary` SHALL estar disponible solo para roles `owner` y `admin`; otros roles SHALL recibir denegación auditada.

#### Scenario: Operations denegado
- **WHEN** un usuario con rol `operations` invoca `get_payroll_summary`
- **THEN** la tool deniega el acceso y no devuelve totales de nómina

#### Scenario: Owner permitido
- **WHEN** un `owner` invoca `get_payroll_summary` con un rango válido
- **THEN** recibe un resumen derivado de la misma lógica de negocio que el export de nómina del portal

### Requirement: Billing summary no usa Stripe Cadenza

`get_billing_summary` SHALL resumir estado de cobro al cliente (excepciones / gaps mientras no exista facturación KAN-205) y MUST NOT leer facturas ni suscripción Stripe de Cadenza (`cadenza_billing_invoices` / APIs de plan).

#### Scenario: No SaaS invoices
- **WHEN** se ejecuta `get_billing_summary`
- **THEN** el resultado no incluye datos de la suscripción SaaS de Cadenza ni de `cadenza_billing_invoices`

### Requirement: Sin códigos de acceso ni instrucciones en outputs

Los outputs de tools SHALL ser datos estructurados (no instrucciones al modelo) y MUST NOT incluir `gate_code` ni otros secretos de propiedad.

#### Scenario: Property con gate_code en BD
- **WHEN** `get_customer` o `search_customers` devuelve una propiedad que tiene `gate_code` almacenado
- **THEN** el payload de la tool no contiene el valor ni el campo `gate_code`

### Requirement: Auditoría y rate limit por usuario

Cada invocación de tool SHALL registrarse (usuario, empresa, tool, resultado/estado) y el servidor SHALL aplicar un rate limit por usuario con error controlado al excederse.

#### Scenario: Llamada exitosa auditada
- **WHEN** una tool completa con éxito
- **THEN** queda un registro de auditoría con user, company, tool_name y status ok

#### Scenario: Rate limit
- **WHEN** un usuario excede el límite configurado de llamadas
- **THEN** la tool no ejecuta la query de negocio y responde error de rate limit (status auditado)

### Requirement: Consultas con JWT de usuario nunca service role

Toda query de tool MCP SHALL usar el cliente Supabase autenticado con el JWT del usuario final; el service role MUST NOT usarse para leer datos de negocio en el path MCP.

#### Scenario: Path de datos
- **WHEN** cualquier tool v1 lee tablas de negocio
- **THEN** la lectura ocurre bajo RLS del usuario OAuth, no con la service role key
