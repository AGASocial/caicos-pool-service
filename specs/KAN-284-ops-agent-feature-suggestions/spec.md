# KAN-284 — Operations agent accepts feature suggestions

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-284 |
| **Epic** | [KAN-201](https://agasocial.atlassian.net/browse/KAN-201) (ops-agent) — Relates to [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) / [KAN-217](https://agasocial.atlassian.net/browse/KAN-217) |
| **Status** | Draft — specs only; Gabriel approves before code |
| **PR** | _(none yet — docs branch only)_ |

> Privacy: no customer or staff data. Use "QA tenant" in examples — never real emails, company names, or suggestion text that identifies a customer.
> No secrets: env var **names** only. This branch adds **no app code, no migrations applied, no DB writes**.

## What exists today (inventory)

| Piece | Today | Gap |
|-------|-------|-----|
| **Ops agent chat** | `POST /api/ops-agent/chat` (`admin-portal/src/app/api/ops-agent/chat/route.ts`) — office roles only when `OPS_AGENT_ENABLED`; streams via AI SDK `streamText` + tools | No way to capture product feedback |
| **Tools** | `createOpsAgentTools` in `admin-portal/src/lib/ops-agent/tools.ts` — five **read-only** tools: `get_todays_jobs`, `get_incomplete_visits`, `get_open_issues`, `get_report_deliveries`, `get_dashboard_summary` (`OPS_AGENT_TOOL_NAMES`) | No write / suggestion tool |
| **Prompt** | `buildOpsAgentInstructions` in `admin-portal/src/lib/ops-agent/prompt.ts` — states assistant is strictly READ-ONLY and cannot create/change anything | Must allow one confirmed write: feature suggestion |
| **AI path** | All model traffic via Vercel AI Gateway + OIDC (`admin-portal/src/lib/ai/gateway.ts`); no Groq | Unchanged — new tool still only runs after Gateway turn |
| **Logging** | `cadenza_ops_agent_*` tables + `logToolCall` (`lib/ops-agent/log.ts`) | Suggestion rows are separate product data, not chat logs |
| **Email cron pattern** | Monday digest: `GET /api/cron/monday-digest`, flag `MONDAY_DIGEST_ENABLED` default off, Resend (`lib/email/digest-mailer.ts`, `lib/monday-digest-config.ts`), registered in `admin-portal/vercel.json` | Reuse pattern for optional weekly suggestions digest |
| **Super admin** | No platform / super-admin role in schema or app today (self-serve design note: platform staff tooling deferred) | Need env allow-list for cross-company review |
| **Menu** | `Navigation.tsx` — no item for suggestions; project rule: do not add sidebar items pending Cadenza nav proposal | Review UI must not add a main-nav item |

## Problem

Office users talk to Ask Cadenza about day-to-day ops. When they propose a product feature, there is nowhere durable to capture it with company/user attribution and a review status. Gabriel and the PO cannot triage suggestions without asking people to email outside the product.

## Scope

### In scope

- New ops-agent tool that, **after the user confirms** the agent's paraphrase, inserts a suggestion row (`company_id`, `user_id`, text, `created_at`, `status`).
- EN/ES conversation copy and assistant behavior (answer in the user's language — already in prompt).
- Migration (proposed SQL only in `plan.md`) for `cadenza_feature_suggestions` with RLS.
- A **review path** for Gabriel / PO: compare admin list vs weekly email; this ticket **recommends one** (see ADR-002).
- Flag-gated weekly digest email to configured reviewer addresses only (never customers), default **off**.

### Non-goals

- Applying the migration from this docs branch.
- Adding a sidebar / main-menu item in `Navigation.tsx`.
- Customer-facing feedback forms or public roadmap.
- Letting company users change `status` (triage is platform-only).
- Changing AI Gateway / OIDC setup.
- Technician mobile app.

## Análisis UX previo

Required before implementation. Gabriel must approve this section (and the rest of the spec) before coding.

### Usuario y momento

- **Who:** Office roles already allowed to use the ops agent (`owner`, `admin`, `operations`) via `canUseOpsAgent` / `resolveOpsAgentAccess`.
- **Moment:** Mid-conversation in the Ask Cadenza Sheet (`OpsAgentLauncher` / `OpsAgentAssistant`) while they are on any authenticated admin screen. They realize a missing capability and say so in natural language (EN or ES).
- **Reviewers:** Gabriel and the PO — **not** via a new sidebar item. They consume the recommended weekly digest (and optionally a deep-link list later).

### Job story

When I am talking to Cadenza about operations and I think of a product improvement, I want Cadenza to confirm what it heard and save it once I agree, so that the Cadenza team can review it later without me leaving the page or writing a separate email.

### Flujo (AC-UX-1)

1. User has Ask Cadenza open (`OPS_AGENT_ENABLED`, office role).
2. User describes a feature idea in free text (EN or ES).
3. Assistant **does not** call the save tool yet. It replies with a short confirmation of what it understood (paraphrase + optional clarification question) and asks the user to confirm or edit.
4. User confirms (e.g. "yes", "sí", "guarda", "save that") or corrects the paraphrase; assistant may ask once more if still ambiguous.
5. On clear confirmation, assistant calls `save_feature_suggestion` with the finalized text. Tool inserts one row (`status = 'new'`).
6. Assistant tells the user it was saved and that the Cadenza team will review it (no promise of delivery date).
7. If the user never confirms, nothing is written.
8. Reviewers receive the optional weekly digest only when the digest flag is on (default off). No customer emails.

### Dónde vive en la navegación (AC-UX-2)

- **Capture:** Existing Ask Cadenza header control + Sheet only. **No** change to `Navigation.tsx`.
- **Review (recommended v1):** Email digest only — no new UI route required for launch.
- **If a list UI is approved later (not recommended for v1):** host under **Settings** as a super-admin-only page (e.g. `/settings/feature-suggestions`) visible only to emails in `FEATURE_SUGGESTIONS_REVIEWER_EMAILS`, **or** leave placement pending Cadenza's navigation proposal. Do **not** add a main sidebar item in this ticket.
- **Status:** Settings sub-nav change is optional and reviewer-gated; main menu stays unchanged.

### Text wireframe (AC-UX-3)

Sheet (confirmation turn):

```
| You: It would help if we could export open issues to CSV.     |
| Assistant: I understand you want an export of open issues     |
| to CSV from the office portal. Should I save this as a        |
| feature suggestion for the Cadenza team?                      |
|                                                               |
| You: Yes, save it.                                            |
| Assistant: Saved. The Cadenza team can review it. This does   |
| not change anything in your account.                          |
| [ Type a message…                              ] [Send]       |
```

Weekly digest email (reviewers only, flag on):

```
Subject: Cadenza feature suggestions — week of YYYY-MM-DD
Body: count of new suggestions; for each: created_at (UTC),
      company_id (UUID only — no company name required),
      status, truncated suggestion text (no customer PII).
      No "unsubscribe for customers" — reviewers only.
```

### Empty / loading / error (AC-UX-4, AC-UX-5)

| State | What the user sees |
|-------|--------------------|
| **Empty (no suggestion intent)** | Normal ops-agent empty/helper copy — unchanged. |
| **Confirming** | Assistant paraphrase + explicit yes/no ask; Send stays enabled. |
| **Loading (tool running)** | Same as any tool turn: pending/streaming assistant row; Send disabled until turn ends. |
| **Saved** | Short success copy (en/es). No new badge in the header. |
| **Error (insert failed / schema pending)** | Inline transcript error; composer enabled to retry. Do not claim it was saved. |
| **Flag / access off** | Same as KAN-202: no Sheet / 403 — suggestion tool never runs. |
| **Digest flag off** | Cron returns skipped; zero emails (same pattern as Monday digest). |

### Copy (en / es) — user-visible keys (suggested)

| Key | English | Español |
|-----|---------|---------|
| `opsAgent_featureSuggestion_confirmAsk` | Should I save this as a feature suggestion for the Cadenza team? | ¿Guardo esto como una sugerencia de función para el equipo de Cadenza? |
| `opsAgent_featureSuggestion_saved` | Saved. The Cadenza team can review it. This does not change anything in your account. | Guardado. El equipo de Cadenza puede revisarlo. Esto no cambia nada en tu cuenta. |
| `opsAgent_featureSuggestion_error` | I could not save that suggestion. Please try again in a moment. | No pude guardar esa sugerencia. Inténtalo de nuevo en un momento. |
| `opsAgent_featureSuggestion_cancelled` | OK — I will not save a suggestion. | De acuerdo — no guardaré ninguna sugerencia. |

(Implementation may keep most of this in the system prompt rather than UI chrome; keys above cover any fixed UI strings if needed.)

## Requirements

1. Add tool `save_feature_suggestion` to `createOpsAgentTools` / `OPS_AGENT_TOOL_NAMES`, with zod input for finalized suggestion text (max length enforced, e.g. 2000 chars). Execute inserts into `cadenza_feature_suggestions` via the **user JWT client** (same pattern as other tools — no service role in the tool).
2. System prompt (`buildOpsAgentInstructions`) must: (a) describe when to use the tool; (b) require paraphrase + explicit user confirmation **before** calling; (c) clarify this is the only write path and still forbids job/route/assignment changes.
3. On insert: set `company_id` and `user_id` from tool context (`OpsAgentToolContext`), `status = 'new'`, `created_at` default `now()`, store the confirmed text only (no customer names invented by the model).
4. RLS: authenticated company members may `INSERT` and `SELECT` rows for their `company_id` only; no authenticated `UPDATE`/`DELETE` for company users. Cross-company `SELECT` only for platform reviewers (see ADR-003) or `service_role` for cron.
5. Log tool calls through existing `logToolCall` when conversation ids are present (same as other tools).
6. Review path v1 (recommended): `GET /api/cron/feature-suggestions-digest` weekly, Bearer `CRON_SECRET`, flag `FEATURE_SUGGESTIONS_DIGEST_ENABLED` default off, recipients from `FEATURE_SUGGESTIONS_DIGEST_TO` (comma-separated emails). Never customers. Outside production, restrict to QA-safe addresses (mirror monday-digest guard pattern).
7. EN/ES: assistant answers in the language of the user message (existing rule).

## Acceptance criteria

- [ ] **AC-UX-1:** Flow matches Análisis UX previo (confirm → then save; no save without confirmation).
- [ ] **AC-UX-2:** No new item in `Navigation.tsx` / main sidebar.
- [ ] **AC-UX-3:** Confirmation + saved copy behave as wireframe (en/es).
- [ ] **AC-UX-4:** Loading/error/cancel states do not claim a write on failure or cancel.
- [ ] **AC-UX-5:** Digest disabled by default; when off, cron sends nothing.
- [ ] **AC-1:** After user confirmation, `save_feature_suggestion` inserts one row with `company_id`, `user_id`, text, `created_at`, `status='new'`.
- [ ] **AC-2:** Without confirmation in the conversation, the tool is not called (prompt + unit/fake-provider tests).
- [ ] **AC-3:** Tool uses user JWT; cannot insert for another `company_id` / `user_id` than the caller.
- [ ] **AC-4:** Company A cannot `SELECT` company B's suggestions via RLS.
- [ ] **AC-5:** Company users cannot `UPDATE` `status` or `DELETE` rows (RLS deny).
- [ ] **AC-6:** AI still goes only through Gateway + OIDC; no Groq / new provider keys.
- [ ] **AC-7:** Weekly digest cron: 401 without `CRON_SECRET`; when flag off → 200 skipped, zero sends; when on → email only allow-listed reviewers, never customers.
- [ ] **AC-8:** Migration SQL + rollback + RLS documented in `plan.md` and marked **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** — not applied from this docs branch.

## Data model (summary)

Table `cadenza_feature_suggestions` (new). Full SQL in `plan.md`.

| Column | Type | Notes |
|--------|------|--------|
| `id` | uuid pk | `gen_random_uuid()` |
| `company_id` | uuid not null | FK `cadenza_companies` ON DELETE CASCADE |
| `user_id` | uuid not null | FK `cadenza_profiles` |
| `suggestion_text` | text not null | confirmed paraphrase; length check |
| `status` | text not null | `new` \| `reviewed` \| `planned` \| `declined`; default `new` |
| `created_at` | timestamptz not null | default `now()` |
| `updated_at` | timestamptz not null | default `now()`; trigger |

## Edge cases

- User says "add a feature to reassign all jobs" — assistant still must **not** reassign; may offer to save a suggestion after confirm.
- Duplicate similar suggestions: allow duplicates in v1 (no uniqueness); reviewers triage.
- Cap reached (`OPS_AGENT_CAP_REACHED`): no model/tool calls — suggestion cannot be saved in that turn.
- Schema pending: tool returns structured error; assistant uses error copy.
- Empty or whitespace-only text: tool rejects; no insert.
- Digest with zero `new` rows that week: skip send (no empty spam).

## AC → test traceability

| AC | Test |
|----|------|
| AC-UX-1..5 | Component / prompt / cron unit tests; manual Sheet walkthrough en+es |
| AC-1, AC-2 | `tools.test.ts` + chat route / fake-provider tests |
| AC-3, AC-4, AC-5 | RLS SQL tests or dual-QA-tenant E2E |
| AC-6 | Assert no `@ai-sdk/groq` import on suggestion path; Gateway model id |
| AC-7 | Cron route unit tests (mirror monday-digest) |
| AC-8 | Review of `plan.md` SQL only in docs PR; apply in later ticket after Gabriel OK |

## Open questions

| # | Question | Recommendation |
|---|----------|----------------|
| OQ-1 | Review via admin list vs weekly email? | **Weekly email digest (flag off by default)** for v1. No nav item; matches Monday digest. Defer list UI unless Gabriel insists (then Settings-only, reviewer emails). |
| OQ-2 | How to define "super admin" without a role? | Env allow-list `FEATURE_SUGGESTIONS_REVIEWER_EMAILS` / digest `FEATURE_SUGGESTIONS_DIGEST_TO`. No schema role in v1. |
| OQ-3 | Can company users read their own company's suggestions in-product? | **Yes via RLS SELECT** for transparency, but **no UI** in v1 (email is enough). Avoids nav work. |
| OQ-4 | Should status updates be API/UI in this ticket? | **No.** Service-role / SQL triage or a later ticket. Schema supports statuses now. |
| OQ-5 | Max suggestion length? | **2000 characters** (align with `MAX_QUESTION_CHARS` on chat). |

## As built

_(fill after implementation)_
