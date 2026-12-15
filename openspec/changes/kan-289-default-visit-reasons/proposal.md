# Proposal: Default visit reasons so one-off jobs can be created

Jira: https://agasocial.atlassian.net/browse/KAN-289

Related: visit-reasons migration `20260328140000_…`; cant-service seed `20260621120000_…`; [KAN-281](https://agasocial.atlassian.net/browse/KAN-281); [KAN-157](https://agasocial.atlassian.net/browse/KAN-157).

SDD: `specs/KAN-289-default-visit-reasons/`.

## Why

New companies no longer receive default rows in `cadenza_visit_reasons` because later `handle_new_user` replacements dropped that seed. The Trabajo puntual form requires a visit type, so the select is empty and one-off jobs cannot be created.

## What Changes

- **Code-only:** `ensureDefaultVisitReasons` on `GET /api/visit-reasons` and form-data when the active catalog is empty (owner/admin insert via existing RLS).
- Empty-state copy on `/jobs/new` when the catalog is still empty (en/es).
- Shorter cache / `no-store` after seed.
- Optional DB trigger + backfill SQL documented in `plan.md` — **not applied** under the Dec 15 2026 approval.

## Non-goals

- No new admin menu or visit-type settings page.
- Do not make visit type optional for Trabajo puntual.
- Do not run shared-DB migrations/backfill scripts in this PR.
- No Vercel/Stripe/Jira automation from this change.

## Capabilities

### New Capabilities

- `visit-reasons`: App-side ensure of the default visit-type catalog for empty companies, plus admin form empty-state UX so one-off jobs remain creatable.

### Modified Capabilities

None.

## Impact

- **Database:** no migration in this PR (optional SQL gated in plan.md).
- **Admin portal:** visit-reasons API ensure; `jobs/new` empty UX; messages en/es.
- **Monthly cost:** $0.
- **Rollback:** revert the PR.
