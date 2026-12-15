# KAN-284 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-284

ADR-style entries. Chronological.

---

## ADR-001: First ops-agent write tool — only after explicit user confirmation

**Status:** Proposed

### Context

KAN-202 made the ops agent strictly read-only (`tools.ts` + `prompt.ts`). KAN-284 needs a durable store for feature ideas. Saving without confirmation would risk garbage rows and surprise users.

### Options

1. Auto-save whenever the model detects a feature request (no confirm).
2. Two tools: `draft_feature_suggestion` + `confirm_feature_suggestion`.
3. Single tool `save_feature_suggestion`; system prompt requires paraphrase + explicit user confirmation before the call.

### Decision

**(3)** One tool. Confirmation is conversational and enforced in instructions + tests. Keeps the tool surface small and matches how office users already chat.

### Consequences

- Positive: simple API; aligns with existing `define()` logging wrapper.
- Negative: model might call early — mitigate with strong prompt wording and fake-provider unit tests.
- Follow-up: if false saves appear in production, revisit a two-step tool or a server-side "pending" state.

---

## ADR-002: Review path — weekly email digest (not admin list) for v1

**Status:** Proposed

### Context

Gabriel and the PO need to review suggestions. Options were an admin-only (super admin) list vs a periodic summary email (flag off by default, never to customers). Project forbids unexplained new main-nav items; no platform role exists today.

### Options

1. Super-admin list UI in admin portal (new page; risk of nav/Settings churn).
2. Weekly email digest behind `FEATURE_SUGGESTIONS_DIGEST_ENABLED` (default off), recipients from env.
3. Both in the same ticket.

### Decision

**(2)** Weekly digest only for v1. **Recommendation:** ship email first; defer list UI. If a list is needed later, put it under Settings (reviewer emails only) or wait for Cadenza's navigation proposal — **do not** add a `Navigation.tsx` item in this ticket.

### Consequences

- Positive: zero main-nav change; reuses Monday-digest cron/Resend patterns; safe default off.
- Negative: no in-app triage UI until a follow-up.
- Follow-up: optional Settings list + status PATCH API.

---

## ADR-003: No schema `super_admin` role — env allow-lists for reviewers

**Status:** Proposed

### Context

Spec asks for "super admin" cross-company read. Codebase has no platform staff role (noted as deferred in self-serve signup design docs).

### Options

1. Add `platform_admin` / `super_admin` role to `cadenza_profiles` (**REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** + auth implications).
2. Env email allow-lists for digest recipients and any future list API; cron uses service role.
3. Hard-code emails in source (rejected).

### Decision

**(2)** Env allow-lists. RLS stays company-scoped for authenticated users; cross-company aggregation only on the server with service role for cron (or reviewer-gated API later).

### Consequences

- Positive: no auth-model migration; clear blast radius.
- Negative: rotating reviewers means editing Vercel env (Gabriel pastes).

---

## ADR-004: Status enum on the row; company users cannot update it

**Status:** Proposed

### Context

Statuses requested: e.g. `new` / `reviewed` / `planned` / `declined`.

### Decision

Store `status` with a CHECK constraint; default `new`. No authenticated UPDATE policy. Triage via service role / later platform API.

### Consequences

- Company transparency SELECT is allowed by RLS but v1 ships **no** company-facing list UI (ADR-002).

---

## ADR-005: AI remains on Vercel AI Gateway + OIDC only

**Status:** Proposed

### Context

Standing rule from KAN-202 / KAN-203: all AI through Gateway with OIDC (`lib/ai/gateway.ts`).

### Decision

No new provider. Feature-suggestion turns use the same `streamText` path and model resolution as today.

### Consequences

- Cost still counts against the company ops-agent monthly cap (`ops_agent_monthly_cap_usd` / `cap.ts`).
