# Spec Delta: technician-close-day

## Purpose

Give technicians an explicit end-of-day close action on the Jobs tab with a visit summary and confirmation, without requiring a new database table or new admin-portal menu items in v1.

## ADDED Requirements

### Requirement: Close day when the route is fully handled

When the technician’s jobs for the local calendar day are all closed-for-day (completed or skipped) and at least one job exists, the Jobs tab SHALL offer a Close day action.

#### Scenario: All visits completed or skipped
- **WHEN** every job on today’s list is completed or skipped
- **THEN** Close day is available to the technician

#### Scenario: Open visits remain
- **WHEN** any job is pending, en_route, or in_progress
- **THEN** Close day is not available as a successful confirm path (hidden or disabled with explanation)

### Requirement: Summary before confirm

Activating Close day SHALL show a summary including completed count, skipped count, and open count (zero when enabled correctly), then require explicit confirm or cancel.

#### Scenario: Confirm close
- **WHEN** the technician confirms Close day with no open visits
- **THEN** the app shows a success acknowledgment for the day

#### Scenario: Cancel
- **WHEN** the technician cancels the close-day sheet
- **THEN** no close acknowledgment is stored and the Jobs tab returns to its prior state

### Requirement: No new admin menu; existing office views suffice

v1 SHALL NOT add an admin-portal main navigation item for day closure. Office users continue to see visit outcomes through existing Live Status Board and Jobs experiences.

#### Scenario: Specs-approved implementation
- **WHEN** KAN-288 is implemented per the approved SDD
- **THEN** `Navigation.tsx` gains no new sidebar item for close-day

### Requirement: Prefer no migration in v1

v1 SHALL treat per-job statuses as the system of record and MAY store close acknowledgment only on-device. A shared `day_closures` table is out of the recommended v1 path.

#### Scenario: Implementation without migration
- **WHEN** KAN-288 ships as recommended
- **THEN** no shared-database migration for day closures is applied
