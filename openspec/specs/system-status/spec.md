# system-status Specification

## Purpose
Show a bilingual maintenance or incident banner in the admin portal and technician app that operators can turn on or off without a deploy and without adding a new admin menu item.

## Requirements

### Requirement: Active banner visible in admin and mobile

When an active, time-valid system status exists, the admin portal dashboard layout and the technician app root layout SHALL display its severity-appropriate banner using message_es or message_en according to the active locale, with optional link. When none is active, no banner SHALL render.

#### Scenario: Active critical banner on admin

- **WHEN** an active critical status row is effective and an office user opens the admin dashboard
- **THEN** a full-width banner shows the locale message and is not dismissible

#### Scenario: Inactive means no banner

- **WHEN** no active time-valid status exists
- **THEN** neither admin nor technician layouts show a system-status banner

#### Scenario: Technician app shows banner

- **WHEN** an active warning status is effective and a technician opens the app
- **THEN** the banner appears above the main job list content with the correct locale message

### Requirement: Accessibility of the banner

Info and warning banners SHALL use a status live region; critical banners SHALL use an alert live region. Contrast MUST meet WCAG AA. Dismiss, when allowed, MUST be a labeled button and MUST NOT apply to critical severity.

#### Scenario: Info banner can be dismissed for the session

- **WHEN** severity is info and the user activates dismiss
- **THEN** the banner hides for that browser/app session without deleting the server row

#### Scenario: Critical cannot be dismissed

- **WHEN** severity is critical
- **THEN** no dismiss control is offered

### Requirement: Public read, restricted write

Clients MAY read currently effective status rows. Ordinary authenticated tenant roles MUST NOT insert, update, or delete system status rows. Activation and deactivation SHALL be performed via a service-role script or other allowlisted operator path documented in the runbook — not via a new sidebar menu item.

#### Scenario: Anonymous can read active status

- **WHEN** a client selects effective active rows under RLS
- **THEN** the row fields needed for the banner are returned without tenant PII

#### Scenario: Tenant owner cannot write status

- **WHEN** an authenticated company owner attempts INSERT or UPDATE on system status without service role
- **THEN** the database rejects the write

### Requirement: No new navigation item

The system SHALL NOT add a sidebar or settings menu entry for system status in this change. Operator controls live in CLI/runbook (and optionally a hidden non-linked route).

#### Scenario: Nav unchanged

- **WHEN** the admin portal navigation is rendered after this feature ships
- **THEN** no new menu label for maintenance or system status appears
