# Proposal: Default visit reasons so one-off jobs can be created

Jira: https://agasocial.atlassian.net/browse/KAN-289

Related: visit-reasons migration `20260328140000_…`; cant-service seed `20260621120000_…`; [KAN-281](https://agasocial.atlassian.net/browse/KAN-281) (wizard after company exists); [KAN-157](https://agasocial.atlassian.net/browse/KAN-157) ad-hoc jobs.

SDD: `specs/KAN-289-default-visit-reasons/`. Gabriel approves before implementation.

## Why

New companies no longer receive default rows in `cadenza_visit_reasons` because later `handle_new_user` replacements dropped that seed while keeping cant-service seeding. The Trabajo puntual form requires a visit type, so the select is empty and one-off jobs cannot be created.

## What Changes

- Add `seed_visit_reasons_for_company` and call it from `handle_new_user` on company signup (alongside cant-service seed).
- One-time backfill for companies with **zero** visit reasons.
- Empty-state copy on `/jobs/new` when the catalog is empty (en/es).
- Sync `docs/schema.sql` with the restored trigger behavior.

## Non-goals

- No new admin menu or visit-type settings page.
- Do not make visit type optional for Trabajo puntual.
- Do not apply SQL from the docs branch; Gabriel approves shared-DB work.
- No Vercel/Stripe/Jira automation from this change.

## Capabilities

### New Capabilities

- `visit-reasons`: Per-company visit-type catalog seeding on company creation, backfill for empty catalogs, and admin form behavior when the list is empty so one-off jobs remain creatable.

### Modified Capabilities

None.

## Impact

- **Database:** migration (function + `handle_new_user` replace + data backfill). **Requires Gabriel approval on shared DB.**
- **Admin portal:** `jobs/new` empty UX; `messages/en.json` / `es.json`.
- **Monthly cost:** $0.
- **Rollback:** restore prior `handle_new_user` body; optionally drop seed function; data rollback only with Gabriel OK.
