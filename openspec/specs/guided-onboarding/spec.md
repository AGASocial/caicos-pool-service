# guided-onboarding Specification

## Purpose

Guided post-signup setup wizard with progress derived from existing company data (no migration).

## Requirements

### Requirement: Derived setup progress without migration

The system SHALL derive setup completion from company phone, technician profiles, properties, and routes with stops. It SHALL NOT require an onboarding_progress column or table.

#### Scenario: Empty company shows Hoy card

- **WHEN** a company has zero technicians and zero properties and incomplete steps
- **THEN** the dashboard setup card is shown

#### Scenario: Existing ops graph does not show the card

- **WHEN** a company already has at least one technician or one property
- **THEN** the setup card is hidden even if phone is missing

### Requirement: Post-checkout continues to wizard

After successful onboarding checkout verification, the primary CTA SHALL navigate to `/wizard`. Free plan start SHALL also route to `/wizard`.

#### Scenario: Success CTA

- **WHEN** the owner clicks Continue setup on onboarding success
- **THEN** they land on the guided wizard
