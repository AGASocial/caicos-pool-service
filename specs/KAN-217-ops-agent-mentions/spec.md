# KAN-217 — @mentions in Preguntar a Cadenza

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-217 |
| **Epic** | [KAN-201](https://agasocial.atlassian.net/browse/KAN-201) (Relates to [KAN-28](https://agasocial.atlassian.net/browse/KAN-28)) |
| **Related** | [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) (Phase A, shipped); [KAN-216](https://agasocial.atlassian.net/browse/KAN-216) (Phase B actions, draft, not approved) |
| **Status** | Built — shipped to production 30 Nov 2026. |
| **PR** | [#85](https://github.com/AGASocial/caicos-pool-service/pull/85) → `develop` (`9a67a48`); [#86](https://github.com/AGASocial/caicos-pool-service/pull/86) → `main` (`ceda350`). |

> Privacy: no customer data in this file. Details in Jira.
>
> Phase A (shipped): header button **Ask Cadenza** / **Preguntar a Cadenza ⌘K** opens a right-hand Sheet; roles `owner`, `admin`, and `operations` only; `OPS_AGENT_ENABLED`; $5 monthly cap per company; AI Gateway with OIDC; read-only tools using the user's JWT and RLS. Assistant replies render through `OpsAgentMarkdown` (`react-markdown`, `skipHtml`, no raw HTML; internal paths and http(s) only). Spec: [`specs/KAN-202-ops-agent/spec.md`](../KAN-202-ops-agent/spec.md).
>
> This ticket does not implement KAN-216 actions. It defines how a mention becomes an unambiguous `user_id` so those tools can consume it later (for example, “reasigna las visitas de mañana a @Juan”).

## Problem

Office staff already chat with the operations assistant in the **Preguntar a Cadenza** Sheet. When they want the assistant to act on a person (“move tomorrow's visits to Juan”), a typed first name is ambiguous: two people can share a name, a technician may be inactive, and a typo can point at the wrong teammate. Gabriel wants to type `@` and pick a technician or operator **of their own company**, so the assistant receives a verified `user_id`. Without that contract, KAN-216's propose tools have to guess from names and already plan to ask a clarifying question when a name is missing or ambiguous.

## Scope

### In scope

- Autocomplete in the existing ops-agent composer when the user types `@`: name, role, and avatar, keyboard (ArrowUp / ArrowDown / Enter / Tab / Escape), and ARIA combobox / listbox.
- Mention chips in the composer and in sent user (and, if echoed, assistant) messages, compatible with the safe Markdown renderer.
- A dedicated, authenticated search endpoint scoped to the caller's company, enforced with the user JWT and existing RLS, plus an explicit `company_id` filter (defense in depth).
- A structured `mentions` array on `POST /api/ops-agent/chat`, plus a mention token in the message text, so the model and (later) KAN-216 tools receive a verified `user_id`.
- Server-side validation of every mention (same company, real profile). Foreign or forged ids are dropped; they are never forwarded to the model or to tools.
- Handling of inactive technicians and duplicate names.
- i18n en/es and a usable layout at 375 / 768 / 1280 px.
- Unit and local E2E tests (QA tenants only) when implementation is approved, including cross-company isolation.
- A **proposed** additive migration (optional `mentions jsonb` on `cadenza_ops_agent_messages`) and rollback SQL, written in this spec only — **not applied now**.

### Non-goals

- Adding any item to the admin-portal sidebar or any menu (`Navigation.tsx` stays unchanged). Cmd/Ctrl-K continues to open the Sheet, not a jump-to palette (KAN-213 / KAN-214).
- Implementing KAN-216 write actions, propose/confirm cards, or `OPS_AGENT_ACTIONS_ENABLED`.
- Notifying the mentioned person (email, push, in-app, SMS). A bare mention must not notify anyone in this phase.
- Mentioning customers, properties, jobs, or people from another company.
- Changing Vercel production environment variables.
- Applying any database migration before Gabriel approves this spec.
- A new kill switch (the Sheet is already behind `OPS_AGENT_ENABLED`). See open questions.

## Análisis UX previo

This section is the source of truth for the mentions interface. Gabriel reviews the wireframe and this placement before implementation starts.

### Usuario y momento del día

- **Who:** Office staff with access to the assistant: `owner`, `admin`, and `operations`. Same audience as KAN-202.
- **Moment:** They already have the **Preguntar a Cadenza** Sheet open (header button or Cmd/Ctrl-K). They are typing a question or, later, an action request, and need to point at a specific teammate without leaving the composer.
- **Who it is not for:** Technicians and any other non-office role. They never see the Sheet, and the mentions endpoint returns 403. Users of another company are never listed.

### Job story

Cuando estoy en el panel Preguntar a Cadenza y quiero referirme a un técnico u operador de mi empresa (por ejemplo, para que el agente sepa a quién reasignar las visitas de mañana), quiero escribir `@` y elegir a esa persona de una lista con nombre, rol y avatar, para que el agente reciba su `user_id` sin ambigüedad y sin que yo tenga que salir del chat.

### Flujo

1. The user opens **Preguntar a Cadenza** as today (header button or Cmd/Ctrl-K). Focus lands in the composer.
2. They type a message. When they type `@` at the start of the input or after whitespace (not in the middle of a word, so an email address does not open the list), a mention listbox opens above the composer.
3. As they type the query (`@ju`), the list filters by `full_name` (case-insensitive, substring) against **this company only**. Each row shows avatar (or initials), full name, and a localized role label. Inactive people are listed last, muted, with an “Inactive” / “Inactivo” label.
4. ArrowUp / ArrowDown move the highlight. Enter or Tab inserts a chip and closes the list (Enter does **not** send the message while the list is open). Escape closes the list and leaves the typed `@query` as plain text. Click / tap selects the row.
5. The composer shows a compact chip (`@Nombre`) that can be deleted with Backspace as a single unit. More than one mention is allowed in the same message.
6. Send (button, or Enter when the list is closed) posts the visible text, the mention tokens, and the structured `mentions` array. The user bubble in the transcript renders the same chips, not the raw token. A typed `@Juan` that was never chosen from the list stays plain text and is **not** turned into a `user_id`.
7. The assistant answers as today. If KAN-216 is later enabled, propose tools use the verified `user_id` (and still refuse an inactive or non-technician target for assignment, as that spec already states). This ticket does not show a confirm card.

### Dónde vive en la navegación

- Inside the existing right-hand ops-agent Sheet only. No new header button, no new sidebar item, no change to `Navigation.tsx`.
- [x] **No agrega ítem al menú.** The KAN-214 Command primitive remains the Cmd/Ctrl-K helper that opens this Sheet. Mentions use a dedicated inline combobox on the composer, not the Command dialog, so `@` and Cmd/Ctrl-K do not fight.

### Wireframe (texto)

Desktop / tablet (Sheet as a right panel, `sm:max-w-md`, page behind stays usable):

```
+-- current page ----------------+  +-- Sheet: Preguntar a Cadenza [x] --+
|                                |  |                                    |
|  (unchanged route;             |  |  You: reasigna las visitas de      |
|   no new menu item)            |  |  mañana a [@Juan Pérez]            |
|                                |  |                                    |
|                                |  |  Assistant: (Markdown reply)       |
|                                |  |                                    |
|                                |  |  +------------------------------+  |
|                                |  |  | (o) Juan Pérez               |  |
|                                |  |  |     Technician               |  |
|                                |  |  | (o) Juan Pérez               |  |
|                                |  |  |     Operations · Inactive    |  |
|                                |  |  | No matches / Loading…        |  |
|                                |  |  +------------------------------+  |
|                                |  |  [ @ju…                      ] [>] |
+--------------------------------+  +------------------------------------+
```

Mobile (375 px): the Sheet is already full width. The listbox sits **above** the composer, max-height ~40% of the Sheet, scrollable, and must not cover the close control. Chips wrap inside the composer and the user bubble (`max-w-[85%]` as today).

Chip anatomy (composer and transcript):

```
  +------------------+
  | (initials) @Name |
  +------------------+
```

A selected chip is one token: Backspace / Delete removes the whole chip. It is not a clickable navigation link in this phase (there is no public `/team/<id>` profile page to send the user to). Focus styles follow the existing ring used in `OpsAgentMarkdown` links.

### Estados: vacío / carga / error / solo lectura

| State | What the user sees |
|-------|--------------------|
| **Idle (no `@`)** | Composer as today. Placeholder can hint at `@` (see copy table). |
| **List loading** | Listbox open with a short “Looking up teammates…” / “Buscando compañeros…” and a reduced-motion-safe spinner. Composer stays editable. |
| **Empty (no matches)** | Listbox stays open: “No teammates match.” / “Nadie coincide.” The typed `@query` remains so the user can keep editing or press Escape. |
| **Error (search failed)** | Listbox stays open with a non-blocking error: “Couldn't load teammates. Try again.” / “No se pudieron cargar los compañeros. Inténtalo de nuevo.” Nothing is sent. The chat itself is unchanged. |
| **Cap reached / assistant disabled** | Composer already disabled (KAN-202). Mentions do not open. The mentions endpoint returns the same 403 codes as chat when the flag is off or the role is forbidden. |
| **Inactive person** | Row is visible, muted, last in the sort, labeled Inactive / Inactivo. Selecting it still inserts a chip. Assignment refusal is KAN-216, not this ticket. |
| **Duplicate names** | Both rows appear, distinguished by role, avatar / initials, and the inactive label when it applies. |
| **Plain `@` with no query** | Listbox shows the first page of mentionable people (active first, then inactive), capped (see API). |

### Acciones masivas o destructivas

None. Mentions do not write operational data, do not confirm KAN-216 proposals, and do not notify the mentioned person. Enter-to-send must not fire while the list is open, so a mention selection cannot accidentally send a half-written action request.

### Copy (en / es)

User-visible strings. Implementation uses `messages/en.json` and `messages/es.json` with keys such as `opsAgentMention_*`. No customer or person names in this file. Names and avatars in a live list come from the user's own company at runtime.

| Key | en | es |
|-----|----|----|
| `opsAgentMention_listLabel` | Teammates | Compañeros |
| `opsAgentMention_loading` | Looking up teammates… | Buscando compañeros… |
| `opsAgentMention_empty` | No teammates match. | Nadie coincide. |
| `opsAgentMention_error` | Couldn't load teammates. Try again. | No se pudieron cargar los compañeros. Inténtalo de nuevo. |
| `opsAgentMention_inactive` | Inactive | Inactivo |
| `opsAgentMention_role_owner` | Owner | Propietario |
| `opsAgentMention_role_admin` | Admin | Admin |
| `opsAgentMention_role_operations` | Operations | Operaciones |
| `opsAgentMention_role_technician` | Technician | Técnico |
| `opsAgent_placeholder` (update) | Type a question, or @ to mention someone… | Escribe una pregunta, o @ para mencionar a alguien… |

The existing KAN-202 keys (`opsAgent_title` = **Preguntar a Cadenza** / **Ask Cadenza**, send, close, errors, cap) stay as they are in production. Do not revert the title to “Operations assistant”.

### ¿Lo puede hacer el agente de operaciones?

This **is** the operations assistant. Mentions are a composer feature of that Sheet. The agent does not invent mentions; it consumes the verified `user_id`s the user selected. KAN-216 tools may use those ids later; this ticket does not give the model a write tool.

### Criterios UX

- [ ] **AC-UX-1:** Navigation placement matches this section. Mentions live only inside the existing Preguntar a Cadenza Sheet. No new menu item, no new header button, no change to `Navigation.tsx`.
- [ ] **AC-UX-2:** Empty, loading, error, idle, inactive, and duplicate-name states match the table above and are implemented.
- [ ] **AC-UX-3:** Layout works at 375, 768, and 1280 px. At 375 px the listbox sits above the composer, scrolls, and does not cover the Sheet close control. Chips wrap.
- [ ] **AC-UX-4:** WCAG AA and full keyboard use: visible focus; combobox / listbox ARIA (`role="combobox"` + `aria-autocomplete="list"` + `aria-expanded` + `aria-controls` + `aria-activedescendant` on the composer while the list is open; `role="listbox"` / `role="option"`); ArrowUp / ArrowDown / Enter / Tab / Escape as specified; Enter or Tab while the list is open selects and does not send; Escape closes the list, not the Sheet, on the first press (a second Escape may close the Sheet, as today); no keyboard trap. `web-design-guidelines` (and `.cursor/skills/cadenza-ux` when present) is run on the new UI files before the product-code PR.
- [ ] **AC-UX-5:** en/es copy is defined as in the table. Mentions are not a destructive or bulk action; they must not notify the mentioned person and must not confirm a KAN-215 / KAN-216 proposal.

## Requirements

1. Mentions are available only when the ops-agent Sheet is available (authenticated `owner` / `admin` / `operations`, `OPS_AGENT_ENABLED` on).
2. Typing `@` (after start-of-input or whitespace) opens the mention list. Filtering is server-side against `cadenza_profiles` of the caller's company.
3. Each option shows avatar (or initials fallback), `full_name`, localized role, and inactive state when `is_active` is false.
4. Keyboard and ARIA follow AC-UX-4. Existing Cmd/Ctrl-K and Shift+Enter (newline) keep their current meaning.
5. A selected mention becomes a chip in the composer and in the transcript, and a token in the payload: `@[Juan Pérez](user:<uuid>)`.
6. `POST /api/ops-agent/chat` accepts `mentions: [{ userId, displayName, role? }]`. The server re-loads each id with the caller's JWT, keeps only rows whose `company_id` matches the caller, and injects a short verified-mentions block into the model context for that turn.
7. The token in the message text is what the model sees in history (`convertToModelMessages`). `OpsAgentMarkdown` must **not** treat `user:<uuid>` as a navigable href (`sanitizeHref` already drops that scheme). A pre-processor or custom component renders mention tokens as chips instead.
8. A bare `@Name` that was not selected is ordinary text. The server does not invent a `user_id` for it.
9. Cross-tenant isolation: a user of company A never sees or can attach a profile of company B, including if they paste a foreign token or spoof the `mentions` array.
10. No notification is sent because someone was mentioned.
11. KAN-216 consume contract (documentation only in this ticket): propose tools that take a person (`propose_reassign_visits`, `propose_assign_route`, and any later assign/reassign tool) must prefer a verified mention `user_id` over a name match. If the mentioned person is inactive or is not a valid assignee for that action, the propose tool refuses with a clarifying message and writes nothing (already in the KAN-216 draft). Ambiguous bare names still ask a clarifying question when no mention id is present.

## Acceptance criteria

- [ ] **AC-1:** Typing `@` in the ops-agent composer opens a listbox of the caller's company profiles (name, role, avatar/initials). No new menu item appears. _(E2E + unit)_
- [ ] **AC-2:** The list filters as the query changes. A user of company A never receives a profile that belongs to company B, both on `GET /api/ops-agent/mentions` and when posting forged mention ids to chat. _(unit + E2E isolation)_
- [ ] **AC-3:** ArrowUp / ArrowDown move the highlight. Enter and Tab insert the highlighted mention and do not send the message. Escape closes the list and leaves the typed text. Enter with the list closed still sends, as today. _(unit / component + E2E)_
- [ ] **AC-4:** Selected mentions render as chips in the composer and in the sent user bubble, not as raw `@[Name](user:<uuid>)` text. Assistant Markdown still renders bold, lists, and internal job links as in the KAN-202 bugfix; `user:` hrefs are not followed. _(component + E2E)_
- [ ] **AC-5:** `POST /api/ops-agent/chat` includes a structured `mentions` array. The server validates each `userId` against `cadenza_profiles` with the caller's JWT and `company_id`. Invalid, cross-company, or unknown ids are dropped (or the request is rejected with 400 if the client sent only invalid ids — implementation may drop-and-continue when mixed). The model instructions or a per-turn context block list the verified `user_id`, display name, role, and `is_active`. The logged user message stores the validated mentions (see Data model). _(unit)_
- [ ] **AC-6:** Inactive profiles appear, sorted after active ones, labeled Inactive / Inactivo, and can be mentioned. They are marked `is_active: false` in the payload so KAN-216 can refuse assignment later. _(unit + E2E)_
- [ ] **AC-7:** Two profiles that share `full_name` both appear, disambiguated by role, avatar/initials, and inactive label when relevant. Selecting one attaches that row's `user_id` only. _(unit + E2E)_
- [ ] **AC-8:** A message that only types `@Nombre` without picking a suggestion does not add a structured mention. _(unit)_
- [ ] **AC-9:** Mentioning someone does not send email, push, SMS, or an in-app notification, and does not call any customer-notification path. _(unit: no notification helpers invoked)_
- [ ] **AC-10:** Unauthenticated mentions/chat requests return 401. A technician or other non-office role gets 403 and never sees the composer. With `OPS_AGENT_ENABLED` off, the mentions endpoint is disabled the same way as chat (403 `OPS_AGENT_DISABLED`) and the button stays hidden. _(unit)_
- [ ] **AC-11:** Copy exists in en and es. The Sheet title remains **Preguntar a Cadenza** / **Ask Cadenza**. _(i18n / E2E)_
- [ ] **AC-UX-1 … AC-UX-5:** see Análisis UX previo.

## Data model & API

### What already exists (no new table of people)

There is **no** `technicians` table. Company staff live in `public.cadenza_profiles`:

- `id` UUID (same as `auth.users.id`)
- `company_id` UUID (required)
- `role` TEXT: `owner` | `admin` | `technician` | `operations`
- `full_name` TEXT
- `phone` TEXT
- `avatar_url` TEXT (assets-bucket path such as `{user_id}/avatar.jpg`, or an external OAuth URL)
- `is_active` BOOLEAN
- `scheduled_deactivation_at` TIMESTAMPTZ (access continues until this instant; treat as active until then)
- `email_confirmed_at` TIMESTAMPTZ (confirmation timestamp only — **email itself is not stored on the profile**)

Existing SELECT policy on `cadenza_profiles`:

```sql
-- "Users can view company profiles"
USING (company_id = public.get_my_company_id());
```

`get_my_company_id()` is `SECURITY DEFINER` and reads the caller's own profile. A user-scoped Supabase client therefore **cannot** select another company's rows. Colleagues can already view profile avatars in the `assets` bucket via “Company members can view profile avatars”.

`GET /api/team` already lists the caller's company profiles (RLS, no explicit `company_id` in the query) but: it requires the `team.view` entitlement, returns no `avatar_url`, and has no search/limit. It is the wrong surface to overload for a typeahead in the assistant.

### Is a new RPC or view required?

**Recommendation: no new RPC and no new view for v1.** Listing and searching can be an ordinary `select` on `cadenza_profiles` with the request's authenticated client, plus an explicit `.eq('company_id', companyId)` and an `ilike` on `full_name` in the API layer (defense in depth on top of RLS).

A new `SECURITY DEFINER` RPC would only be justified if we needed columns the profile cannot see (for example `auth.users.email` as a disambiguating suffix). That is intentionally out of this phase (see open questions). Do not add a denormalized email column unless Gabriel asks for it.

### Proposed migration (not applied)

Additive, idempotent, with a rollback file to be added only at implementation time. Written here so the later PR has a clear contract.

```sql
-- PROPOSAL ONLY. Do not apply until this spec is approved and implementation starts.
-- Rollback: ALTER TABLE public.cadenza_ops_agent_messages DROP COLUMN IF EXISTS mentions;

ALTER TABLE public.cadenza_ops_agent_messages
  ADD COLUMN IF NOT EXISTS mentions JSONB;

COMMENT ON COLUMN public.cadenza_ops_agent_messages.mentions IS
  'KAN-217: validated mentions for a user message, e.g. [{"user_id":"<uuid>","display_name":"…","role":"technician","is_active":true}]. Null for assistant/system rows.';
```

No new indexes are required at typical company sizes (tens of profiles). No change to RLS on the messages table: office roles of the same company already insert/select those rows.

### `GET /api/ops-agent/mentions`

Query: `q` (optional string, trimmed, max ~80 chars), used as a case-insensitive substring on `full_name`.

Gate: the same `resolveOpsAgentAccess()` as chat/status (401 / 403 flag off / 403 forbidden role). Cap-reached does **not** need to block this endpoint (it does not call the model).

Server query (user JWT, never service role):

- `from('cadenza_profiles').select('id, full_name, role, is_active, avatar_url, scheduled_deactivation_at')`
- `.eq('company_id', access.companyId)`
- `.ilike('full_name', %q%)` when `q` is non-empty
- Order: `is_active` desc, then `full_name` asc
- Limit: 8 (open question if Gabriel wants a different cap)

Response (example shape):

```json
{
  "data": [
    {
      "userId": "<uuid>",
      "displayName": "Juan Pérez",
      "role": "technician",
      "isActive": true,
      "avatarUrl": null,
      "scheduledDeactivationAt": null
    }
  ]
}
```

`avatarUrl` may be a usable URL or a storage path; the client falls back to initials if the image is missing. Do not return email, phone, or any other company.

### `POST /api/ops-agent/chat` body addition

Existing fields stay (`messages`, `conversationId`, `localDate`). New optional field:

```ts
mentions?: Array<{ userId: string; displayName?: string; role?: string }>;
```

The latest user message text should contain tokens of the form `@[Display Name](user:<uuid>)` for each selected mention, in place (so history and logs remain readable). Example:

> reasigna las visitas de mañana a @[Juan Pérez](user:11111111-1111-4111-8111-111111111111)

Server steps:

1. Parse tokens from the latest user text **and** union them with the `mentions` array (either source is enough; both are validated).
2. Load those ids with the caller's client, filtered by `company_id`. Drop any id that does not return a row.
3. Persist the validated array on `cadenza_ops_agent_messages.mentions` (after the proposed column exists). Log `content` may keep the tokenized text.
4. Add a short context block to the model instructions for this turn, for example: “Verified mentions in the user's latest message (same company only): Juan Pérez, role=technician, user_id=<uuid>, is_active=true. Prefer these ids when the user talks about these people. You still cannot make changes in Phase A.”
5. Do not trust `displayName` from the client; use the database `full_name`.

`MAX_QUESTION_CHARS` (2000) still applies to the message text.

### Rendering contract with `OpsAgentMarkdown`

`sanitizeHref` in `OpsAgentMarkdown` already rejects the `user:` scheme (and javascript/data/etc.). That is correct: mention tokens must be replaced with a `MentionChip` **before** or **instead of** being parsed as Markdown links. User bubbles today are plain `whitespace-pre-wrap` text; they must go through the same chip parser. Do not enable `rehype-raw`. Do not add `user:` to the allowed href list.

### KAN-216 consumption (contract only)

When Phase B tools land, they should accept an explicit technician/user id and, if the latest turn has verified mentions, use those ids when the user said “@Juan” rather than searching by first name. The KAN-216 edge case “Technician A or B not found / ambiguous name” still applies when there is no verified mention. Inactive or out-of-company targets still refuse with no writes. This ticket does not ship those tools.

## Edge cases

- `@` in the middle of a word (for example a pasted email): do not open the list.
- Two or more `@` mentions in one message: all validated independently; order preserved.
- Pasted token with a foreign uuid, or a spoofed `mentions` array: dropped by the server; never forwarded.
- Mention of the current user: allowed.
- Profile deactivated between list and send: validation sees `is_active: false`; the chip may still be sent; KAN-216 assignment will refuse later.
- `scheduled_deactivation_at` in the future: treat as active; no extra badge required in v1.
- Empty company team besides the caller: the list can include the caller and otherwise shows the empty state.
- IME composition: do not treat Enter as select or send while `isComposing` is true (the composer already guards send this way).
- Rapid typing: debounce the search (~150–200 ms) to avoid a request per key.
- Assistant echoes a mention token: render a chip; still not a notification.

## Preguntas abiertas para Gabriel

**Resolved.** Gabriel approved all eight recommendations (relayed by Cadenza, 30 Nov 2026, 4:08 PM CT). The answers below are now binding for implementation.

1. **¿Quién se puede mencionar?** **Approved:** todos los perfiles de la misma empresa (`owner`, `admin`, `operations`, `technician`). Las tools de KAN-216 que asignan visitas o rutas seguirán aceptando solo técnicos (o el rol que ya permita esa API) y rechazarán al resto.

2. **¿Los técnicos inactivos aparecen en la lista?** **Approved:** sí, al final, atenuados y con la etiqueta “Inactivo” / “Inactive”. Se pueden mencionar. KAN-216 rechazará asignarles trabajo.

3. **¿Una mención sola debe notificar al mencionado?** **Approved:** no en esta fase. Cero correos, push, SMS o avisos in-app. Si más adelante se quiere avisar, será otro ticket y, si implica correo, con un flag apagado por defecto.

4. **¿Cómo se distinguen dos personas con el mismo nombre?** **Approved:** rol + avatar (o iniciales) y, si aplica, la etiqueta de inactivo. No mostrar el email.

5. **¿Hace falta un flag nuevo (`OPS_AGENT_MENTIONS_ENABLED`)?** **Approved:** no. Las menciones viven en el Sheet que ya está detrás de `OPS_AGENT_ENABLED`.

6. **¿Un `@Nombre` escrito a mano, sin elegir de la lista, debe resolverse a un `user_id`?** **Approved:** no. Queda texto plano. Solo un chip elegido (o un token ya válido y revalidado en el servidor) entra al array estructurado.

7. **¿Reutilizamos `GET /api/team` o un endpoint nuevo?** **Approved:** `GET /api/ops-agent/mentions?q=` dedicado, con el mismo gate que el chat, búsqueda, límite y `avatar_url`. No ampliar `/api/team`.

8. **¿Aplicamos alguna migración?** **Approved:** solo la columna aditiva `mentions jsonb` en `cadenza_ops_agent_messages`, con rollback en `supabase/migrations/rollback/20261130220000_ops_agent_message_mentions_rollback.sql`. No hace falta un RPC ni una vista nueva. The migration may be applied now that the spec is approved.

## AC → test traceability

| AC | Test file / name (planned; written at implementation) |
|----|------------------------------------------------------|
| AC-1 | `OpsAgentAssistant` / mention combobox component test; E2E: `@` opens the list in the Sheet, no new nav item |
| AC-2 | Mentions route unit: RLS + explicit `company_id`; chat route unit: forged foreign id dropped; E2E isolation with two QA tenants |
| AC-3 | Component keyboard tests (arrows, Enter, Tab, Escape, Enter-to-send when closed); E2E happy path |
| AC-4 | Chip renderer + `OpsAgentMarkdown` tests (job links still work; `user:` is not a href); E2E chip in transcript |
| AC-5 | `POST /api/ops-agent/chat` unit: validation, context block, log payload |
| AC-6 | Mentions route + UI: inactive last and labeled; payload `isActive: false` |
| AC-7 | Fixture with two same-name profiles; each chip keeps its own id |
| AC-8 | Chat route / composer unit: bare `@Nombre` → empty `mentions` |
| AC-9 | Unit: mentions path does not import or call notification / email helpers |
| AC-10 | Mentions route unit: 401 / 403 role / 403 flag off (shared with chat access tests) |
| AC-11 | i18n keys present in `en.json` / `es.json`; E2E locale check |
| AC-UX-1…5 | E2E at 375 and 1280 px; keyboard / a11y assertions; no `Navigation.tsx` change |

## As built

- **What shipped:** @mentions in the existing Ask Cadenza / Preguntar a Cadenza Sheet. Office users type `@` in the composer and pick any person in their company from an inline autocomplete combobox (name, role, avatar/initials). Picks become chips in a row above the composer and in the transcript. Inactive people are last, dimmed, and labeled Inactive / Inactivo, and they remain mentionable. Duplicate names are disambiguated by role and avatar (no email). There are no notifications in this phase. `GET /api/ops-agent/mentions?q=` uses the same access gate as chat (`resolveOpsAgentAccess`); the monthly cap does not block lookup. Search is scoped with an explicit `company_id` filter plus RLS. Chat accepts a structured `mentions` array plus `@[Name](user:<uuid>)` tokens; the server revalidates every id, drops forged foreign ids, and stores nothing for a bare `@Name`. Verified mentions are persisted on `cadenza_ops_agent_messages.mentions` (jsonb) and injected into the model instructions. `OpsAgentMarkdown` renders mention tokens as non-clickable chips; `sanitizeHref` still rejects the `user:` scheme. No new feature flag and no env changes; mentions ship behind the existing `OPS_AGENT_ENABLED`. `Navigation.tsx` is unchanged.
- **PR:** [#85](https://github.com/AGASocial/caicos-pool-service/pull/85) → `develop` (`9a67a48`); [#86](https://github.com/AGASocial/caicos-pool-service/pull/86) → `main` (`ceda350`).
- **Production:** Vercel deploy `dpl_CEzxAUodS6KbLkf8H9W3CskiUX3o` READY on `admin.cadenzaops.com` (cadenza.app, 30 Nov 2026, 5:09 PM CT). Inspector: https://vercel.com/agasocial/cadenza.app/CEzxAUodS6KbLkf8H9W3CskiUX3o. Marketing site `cadenza.web` `dpl_A5PYa1L9L4go1vXrQrPDSGVpZLyb` also READY.
- **Smoke (2026-11-30, 5:11 PM CT, America/Chicago):** `GET /login` → 307 then 200 (HTML login at `/es/auth/login`); `GET /api/billing/plans` → 200 (6 plans); unauthenticated `POST /api/ops-agent/chat` → 401 (`UNAUTHORIZED`); unauthenticated `GET /api/ops-agent/mentions` and `GET /api/ops-agent/mentions?q=a` → 401 (`UNAUTHORIZED`).
- **Migration:** Additive `mentions jsonb` on `public.cadenza_ops_agent_messages` applied to the shared Development DB `ejhrfnauifgvopshnnuv` after Gabriel approved the spec (not from CI). Recorded as `schema_migrations` version `20261130220959`, name `ops_agent_message_mentions`. Forward: `supabase/migrations/20261130220000_ops_agent_message_mentions.sql`. Rollback (written first, not applied): `supabase/migrations/rollback/20261130220000_ops_agent_message_mentions_rollback.sql`.
- **E2E:** Local Playwright `e2e/ops-agent.spec.ts` 14/14 against Development (`OPS_AGENT_E2E=1`, fake provider, port 3017; QA/qa-billing tenants only; no customer email; no real charges). Login is trimmed out of the public video. MP4: https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-217-ops-agent-mentions.mp4 — GIF: https://raw.githubusercontent.com/AGASocial/caicos-pool-service/e2e-media/kan-217-ops-agent-mentions.gif — 1280 px listbox: https://raw.githubusercontent.com/AGASocial/caicos-pool-service/e2e-media/kan-217-mentions-1280.png — 375 px listbox: https://raw.githubusercontent.com/AGASocial/caicos-pool-service/e2e-media/kan-217-mentions-375.png. The ops-agent suite is skipped in CI because the flag is off on preview/prod.
- **CI:** Core checks on #85 were green (Admin Portal CI, unit tests, lint, Technician App CI, Vercel preview). Preview E2E failed only on the known flakes: `billing-dunning` (Standard active timeout) and `billing-stripe` Free→Standard upgrade via webhook. `full-flow` including the live status board passed. Those are not KAN-217 regressions. Squash-merged with `--admin`.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-217
- **Env vars:** none. Do not change Vercel production or preview env for this ticket.
- **Notes / deltas from this spec:**
  - Composer chips sit in a row above the textarea (a truly inline chip would need a contenteditable composer). Editing text inside a picked `@Name` turns that mention back into plain text so no stale id is sent.
  - Only http(s) `avatar_url` values render as images; storage-path avatars fall back to initials (no signed-URL helper in the portal yet).
  - Forged `user:` tokens in prior chat history are rewritten to plain `@Name` before the model sees them.
  - Escape dismisses the list for that `@` trigger until the trigger is gone; a new `@` after clearing the field reopens it.
  - web-design-guidelines / cadenza-ux: combobox ARIA, `overscroll-contain`, `prefers-reduced-motion` on the spinner, `…` in placeholders and loading, composer `name` + `autocomplete="off"`, decorative avatar `alt=""`, `truncate` + `min-w-0`, `min-h-11` rows. Accepted: session-only Sheet (not synced to the URL, same as KAN-202); list capped at 8 so it is not virtualized; options are `role="option"` on `<li>`.
