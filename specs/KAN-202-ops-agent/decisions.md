# KAN-202 — Decision log

ADR-style entries. Chronological.

---

## ADR-001: Global header button and Cmd/Ctrl-K open a side Sheet, not a nav item

**Status:** Accepted (approved by Gabriel, 2026-11-29; button label amended by ADR-006)

### Context

The assistant needs to be available while office staff are already on dashboard, jobs, or reports. Gabriel is preparing a navigation proposal and asked that this work add **no item** to the admin-portal sidebar or menu. The approved placement for KAN-202 is a global header control. The keyboard shortcut is Cmd/Ctrl-K. The panel is a side Sheet. KAN-202 already exists as the Phase A ticket and must be reused.

### Options

1. Add an "Operations assistant" item to `Navigation.tsx` and a `/ops-agent` page.
2. Put a launcher in the user/account menu in the sidebar footer.
3. A global button on the existing sticky header, plus Cmd/Ctrl-K, that opens a right-hand Sheet, with no sidebar or menu changes.

### Decision

Option 3. The entry point is a compact **Ask Cadenza** button on the right of the existing sticky header (`Navbar`), and the Cmd/Ctrl-K shortcut. Both are available only to `owner`, `admin`, and `operations`, and only when `OPS_AGENT_ENABLED` is on. The conversation opens as a right-hand Sheet over the current page. `Navigation.tsx` is not modified. There is no primary `/ops-agent` route in Phase A. After `.cursor/skills/cadenza-ux` lands on `develop`, implementation must follow that skill.

### Consequences

- Positive: available on every office screen; no nav redesign; does not collide with the upcoming navigation proposal; Cmd/Ctrl-K is not currently used in the admin portal.
- Negative / follow-ups: a later nav proposal that also wants Cmd/Ctrl-K must resolve the conflict. A shadcn Sheet (or equivalent) may need to be added at implementation time; `sheet.tsx` is not in the UI kit today (dialog exists). Implementation waits for Gabriel's approval of this spec.

---

## ADR-002: Vercel AI Gateway with OIDC only (no Groq)

**Status:** Accepted

### Context

Gabriel asked that all new model traffic be centralized on Vercel AI Gateway. Voice notes (KAN-165) still call Groq directly via `@ai-sdk/groq`; a parallel job is migrating that path. This ticket must not add `GROQ_API_KEY` or call Groq directly.

### Options

1. Reuse `@ai-sdk/groq` and `GROQ_API_KEY` (rejected).
2. AI Gateway with a plain `provider/model` string and OIDC (`VERCEL_OIDC_TOKEN`).
3. AI Gateway with a new `AI_GATEWAY_API_KEY` in production.

### Decision

Option 2. Ops-agent model calls use a Gateway model string (default `anthropic/claude-haiku-5.5`, overridable with `OPS_AGENT_MODEL`). Authentication is OIDC. The ops-agent modules must not import `@ai-sdk/groq` or read `GROQ_API_KEY`. A small shared helper `admin-portal/src/lib/ai/gateway.ts` is added so the voice-notes migration can reuse it after rebasing onto `develop`. No production env vars are set in this ticket.

### Consequences

- Positive: one billing/auth path; no new provider secrets; fits the standing rule that Gabriel pastes live keys himself (here, none are required if OIDC works).
- Negative / follow-ups: local dev depends on `vercel env pull` (OIDC tokens expire in about 12 hours). If project-level Gateway OIDC is not enabled, Gabriel turns it on in the Vercel dashboard.

---

## ADR-003: Tools wrap existing queries with the user JWT; no service role

**Status:** Accepted

### Context

The brief requires read-only tools that wrap existing APIs and run with the user's JWT and RLS, never the service role. Voice-note cost caps today use `supabaseAdmin`; that pattern is not allowed here.

### Options

1. HTTP-call the existing `/api/*` routes from the tool (cookie forwarding).
2. Call the same server-side query helpers with the request's `createAuthenticatedRouteClient()` client.
3. Query via the service role and filter in code.

### Decision

Option 2. Tools invoke the same helpers/queries as `/api/jobs`, `/api/open-issues`, `/api/report-deliveries`, and `/api/dashboard`, passing the user-scoped Supabase client. Cap checks and log writes also use that client, so RLS must allow office-role insert/select on the new tables.

### Consequences

- Positive: one authz path; RLS is the isolation boundary; easier to prove "no service role" in tests.
- Negative / follow-ups: RLS policies must be correct or logs/cap reads will fail closed (prefer fail closed over a service-role fallback).

---

## ADR-004: Short-circuit flag and cap before any model or tool call

**Status:** Accepted

### Context

Acceptance criteria require that a disabled flag calls neither the model nor any tool, and that a reached cost cap is explained clearly without calling the model.

### Decision

`POST /api/ops-agent/chat` checks, in order: auth (401), role (403), flag (403 `OPS_AGENT_DISABLED`), schema, then cap. Only if all pass does it construct tools or call the Gateway model. Over-cap returns a user-facing message (and a machine-readable `OPS_AGENT_CAP_REACHED` code) and logs the attempt with zero model tokens. Unit tests mock the model and tools and assert they were not called.

### Consequences

- Positive: the kill switch and cap are enforceable even if a client is stale; no surprise spend.
- Negative / follow-ups: the panel must render the cap message from the API, not wait for a model-written sentence.

---

## ADR-005: Default $5 monthly cap per company, same order of magnitude as voice notes

**Status:** Accepted

### Context

Voice notes use a $5 / company / month cap. The ops agent also needs a per-company cap. No different amount was specified.

### Decision

Default `cadenza_companies.ops_agent_monthly_cap_usd = 5`. Optional env override `OPS_AGENT_MONTHLY_CAP_USD` for emergency ops (still not set in production by this ticket). Month window is UTC calendar month, consistent with the voice-notes helper.

### Consequences

- Positive: predictable, documented, adjustable per company without a deploy.
- Negative / follow-ups: Gateway actual invoice may differ slightly from the estimate; estimates should be conservative (round up to a small decimal).

---

## ADR-006: Header button label is "Ask Cadenza" / "Preguntar a Cadenza" (⌘K kept)

**Status:** Accepted (2026-11-29)

### Context

The approved Análisis UX previo named the header button "Ask operations" / "Preguntar a operaciones". When approving the spec on 2026-11-29, Gabriel chose a product-branded label instead.

### Decision

The visible header button label is **Ask Cadenza** (English) and **Preguntar a Cadenza** (Español), with the `⌘K` shortcut hint kept next to it. The accessible name follows: "Open the Cadenza assistant (Control or Command K)" / "Abrir el asistente de Cadenza (Control o Comando K)". Only `opsAgent_button` and `opsAgent_buttonAria` change. The Sheet title ("Operations assistant" / "Asistente de operaciones") and the empty, error, cap, disabled, forbidden, signed-out, placeholder, and send copy are unchanged. The label stays in the `opsAgent_*` i18n keys so it is easy to change again.

### Consequences

- Positive: the entry point uses the product name; one-line change in `messages/en.json` / `messages/es.json` if it changes again.
- Negative / follow-ups: the button says "Cadenza" while the panel title says "Operations assistant". If Gabriel wants them aligned, change `opsAgent_title` as well.

## ADR-007: Render assistant replies as safe Markdown; Sheet title matches the button

**Status:** Accepted (2026-11-30; requested by Gabriel after testing in production)

### Context

After KAN-202 shipped, Gabriel turned the assistant on in production (OIDC and the Gateway already worked). The model answers with Markdown (`**bold**`, numbered and bulleted lists, and similar), but the Sheet printed that markup as plain text (for example `**Cooper (West)**`, `**159 días**`). The panel header still said "Operations assistant" / "Asistente de operaciones", which no longer matched the approved button label.

### Decision

- Assistant messages are rendered with `react-markdown`. Raw HTML is not executed (`skipHtml`, no `rehype-raw`). Allowed typography is bold, emphasis, lists, and links, styled to the panel (`text-sm`, tight list spacing, underline links). User messages stay plain text.
- Links are sanitized: internal paths (`/jobs/…`) use the i18n `Link`; `http`/`https` URLs open in a new tab with `rel="noopener noreferrer"`; `javascript:`, `data:`, protocol-relative, and other schemes are not turned into links.
- The Sheet title (`opsAgent_title`) is **Ask Cadenza** / **Preguntar a Cadenza**, the same approved label as the header button (ADR-006). Other sheet copy (empty, error, cap, etc.) is unchanged.
- `get_open_issues` returns `href: /jobs/<job_id>` (the same detail route the Incidencias list already uses). The system prompt tells the model to emit a Markdown link to that href for each issue; the local fake provider does the same so E2E can cover it.

### Consequences

- Positive: production answers read as formatted text; the panel title matches the button; each incidencia can be opened in the existing job detail page without a new route.
- Negative / follow-ups: the model must follow the prompt to emit links; the UI still sanitizes whatever href it produces. No new migration or env var.
