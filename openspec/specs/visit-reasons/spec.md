# visit-reasons Specification

## Purpose

Ensure every company has a usable per-tenant visit-type catalog so office users can create one-off (ad-hoc) jobs that require a visit kind, without adding new admin navigation. This change ships a **code-only** ensure via the visit-reasons API (no shared-DB migration in the Dec 15 2026 approval).

## Requirements

### Requirement: Ensure defaults when catalog is empty

When an authenticated company member lists visit reasons and the company has zero active rows, the system SHALL attempt to insert the default visit reason slugs (`routine`, `repair`, `warranty`, `opening`, `quote`, `callback`, `other`) for that `company_id` using the existing table insert path (owner/admin RLS), idempotently on `(company_id, slug)`.

#### Scenario: Empty catalog becomes seeded for owner/admin

- **WHEN** an owner or admin calls `GET /api/visit-reasons` and the company has no active visit reasons
- **THEN** the response includes at least those seven slugs

#### Scenario: Non-empty catalog untouched

- **WHEN** the company already has at least one active visit reason
- **THEN** no default rows are inserted

### Requirement: Dispatch form empty catalog UX

When the admin one-off job form loads zero visit reasons, the system SHALL show bilingual empty-catalog guidance and SHALL NOT add a new sidebar menu item for visit-type management.

#### Scenario: Empty select is explained

- **WHEN** an office user opens Trabajo puntual and the visit-reasons API returns an empty list
- **THEN** they see empty-catalog copy under the visit type field in the active locale

#### Scenario: Seeded catalog allows create

- **WHEN** visit reasons exist and the user selects one on Trabajo puntual with property and date
- **THEN** the job can be created with that `visit_kind_id`

### Requirement: Optional DB trigger deferred

Signup-trigger seeding and SQL backfill MAY be applied later under Gabriel’s shared-DB approval; SQL and rollback remain documented in `specs/KAN-289-default-visit-reasons/plan.md` and SHALL NOT be applied by this change alone.

#### Scenario: Happy path ships without migration

- **WHEN** only the code-only ensure is deployed
- **THEN** no database migration is required for owner/admin first-load seeding
