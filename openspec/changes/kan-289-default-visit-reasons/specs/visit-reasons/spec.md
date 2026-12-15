# visit-reasons

## Purpose

Ensure every company has a usable per-tenant visit-type catalog so office users can create one-off (ad-hoc) jobs that require a visit kind, without adding new admin navigation.

## ADDED Requirements

### Requirement: Seed defaults when a company is created

When a new company is created through the signup trigger (`handle_new_user` company_name path), the system SHALL insert the default visit reason slugs (`routine`, `repair`, `warranty`, `opening`, `quote`, `callback`, `other`) for that `company_id`, idempotently on `(company_id, slug)`.

#### Scenario: New signup has visit reasons

- **WHEN** a user registers with a company name and the company row is created
- **THEN** `GET` of active visit reasons for that company returns at least those seven slugs

#### Scenario: Cant-service and profile fields still seed

- **WHEN** a company is created via the same trigger
- **THEN** cant-service reasons are still seeded and the owner profile still receives `email_confirmed_at` as today

### Requirement: Backfill companies with an empty catalog

The system SHALL provide a one-time backfill that inserts the same defaults for every company that has zero rows in `cadenza_visit_reasons`, without modifying companies that already have one or more reasons.

#### Scenario: Empty company receives defaults

- **WHEN** the backfill runs for a company with no visit reasons
- **THEN** the seven default slugs exist for that company

#### Scenario: Non-empty catalog untouched

- **WHEN** the backfill runs for a company that already has at least one visit reason
- **THEN** no additional default rows are required by this change for that company

### Requirement: Dispatch form empty catalog UX

When the admin one-off job form loads zero visit reasons, the system SHALL show bilingual empty-catalog guidance and SHALL NOT add a new sidebar menu item for visit-type management.

#### Scenario: Empty select is explained

- **WHEN** an office user opens Trabajo puntual and the visit-reasons API returns an empty list
- **THEN** they see empty-catalog copy under the visit type field in the active locale

#### Scenario: Seeded catalog allows create

- **WHEN** visit reasons exist and the user selects one on Trabajo puntual with property and date
- **THEN** the job can be created with that `visit_kind_id`
