# KAN-280 — Decisions

Jira: https://agasocial.atlassian.net/browse/KAN-280

## ADR-001 — Prefer `trial_*` while trialing/paused for DB period columns

**Context:** DB has no separate `trial_start`/`trial_end` columns. Banner and billing UI use `current_period_*`. Stripe's item-level `current_period_end` during a trial is often the **first paid period end**, not `trial_end`.

**Options:** (a) migration for trial columns; (b) map trial_* into `current_period_*` while trialing/paused; (c) live Stripe retrieve on every trial-status call.

**Decision:** (b). No migration. Live retrieve is out of scope and unsafe for agents against prod.

**Consequences:** After trial converts to `active`, the next webhook overwrites periods from item/root billing periods. Existing bad rows need a webhook resend (see spec § Resync).

## ADR-002 — Item before top-level for `current_period_*`

**Context:** Webhook API version can differ from the SDK pin.

**Decision:** Read `items.data[0]` first, then subscription root, then anchor fallback for end only.

## ADR-003 — Signup `next` → onboarding for company create only

**Context:** PKCE confirm uses `next` when `type` is absent; `next=/{locale}` skipped the plan picker.

**Decision:** Company signup → `/{locale}/onboarding`; invite join → `/{locale}`.
