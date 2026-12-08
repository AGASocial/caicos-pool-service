# KAN-272 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-272

> Status: **Drafted — awaiting Gabriel's approval.** No code, no migration, no Vercel / Supabase / Stripe changes.

## Docs (this branch)

- [x] Check Jira: no existing trial ticket → created KAN-272 under epic KAN-28
- [x] Inventory: checkout paths (Checkout Session from onboarding; Subscription API from `/billing/plans`), plans data (no trial), webhooks, `paused` mapping, access, banners, emails, crons
- [x] Spec (`spec.md`: inventory, Análisis UX previo with AC-UX-1..5, scope, requirements, AC-1..14, migration + rollback, costs, rollback, questions 1..9)
- [x] Plan (`plan.md`), decisions (`decisions.md`, ADR-001..007 Proposed), tasks (`tasks.md`)
- [x] **Gabriel approves `spec.md`** (top priority)

## Implementation (only after approval)

- [x] Migration: `paused` in status CHECK (+ rollback); optional `features.trial_days = 30` on Standard/Pro — test DB first
- [x] Trial start in Checkout Session and Subscription API (no card, pause end behavior), eligibility
- [x] Normalizer: `paused` → `paused`; paused/resumed events; checkout `no_payment_required`
- [x] Access: paused → read-only
- [x] Resume on card attach
- [x] `TrialBanner` (3 levels + paused), plan copy, i18n en/es
- [x] Email flag `BILLING_TRIAL_EMAILS_ENABLED` (off), day 23/28 job, gate `trial_will_end`
- [x] Jest + Playwright (Development, Stripe test mode, `pm_card_*`; backdated rows instead of test clocks); screenshots 1280/375; MP4
- [x] web-design-guidelines before the UI PR
- [x] Product PR → `develop`; production with Gabriel's OK; fill As built
