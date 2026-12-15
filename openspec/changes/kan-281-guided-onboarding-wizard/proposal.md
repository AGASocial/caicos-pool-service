# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-281 · Epic KAN-28 · Related: KAN-272, KAN-278, KAN-280

Approved by Gabriel on 14 Dec 2026 (`specs/KAN-281-guided-onboarding-wizard/`).

## Why

After trial checkout, owners land on an empty dashboard with no guided path to company phone, invite, first pool, or first route.

## What Changes

- Derive setup progress from existing tables (no migration).
- Repurpose `/wizard` as 4 skippable steps; success + Free subscribe → wizard.
- Hoy card when ops graph empty (zero techs and zero properties).
- Thin `GET/PATCH /api/companies/me` and `GET /api/setup-progress`.
- EN/ES copy; no new menu item.

### Non-goals

- Migrations for progress or company city/timezone.
- Mobile onboarding; email to real customers.

### Cost / migration

- **Migration:** none. **Monthly cost:** $0.

## Capabilities

### New Capabilities

- `guided-onboarding`: derived progress, wizard steps, Hoy card.

## Impact

Admin portal onboarding success, Free start, wizard, dashboard card, company PATCH.
