# team-invitations Specification

## Purpose

Present company invite codes in the admin portal with localized role labels and locale-correct expiry dates, while keeping day-based expiry computation for new invites.

## Requirements

### Requirement: Localized role on invite success

After an invite code is created, the success summary SHALL show the role using the active UI locale labels (not the raw enum string `technician` / `admin` / `operations`).

#### Scenario: Spanish technician invite

- **WHEN** the app locale is `es` and a technician invite is created
- **THEN** the success summary shows the Spanish technician role label

#### Scenario: English admin invite

- **WHEN** the app locale is `en` and an admin invite is created (owner)
- **THEN** the success summary shows the English admin role label

### Requirement: Locale-aware expiry display

Invite expiry timestamps SHALL be formatted with the active app locale on both the invite success view and the pending invitations list.

#### Scenario: App locale drives formatting

- **WHEN** the same `expires_at` ISO string is shown with locale `es` versus `en`
- **THEN** the formatted strings follow each locale’s conventions (and SHOULD use an unambiguous month style)

#### Scenario: Pending list matches success formatting rules

- **WHEN** unused invites are listed on Team
- **THEN** each row’s expiry uses the app locale formatter (not a bare browser-default `toLocaleDateString()`)

### Requirement: Day-based expiry computation

Creating an invite with `expires_in_days` N (default 7, clamped 1–90) SHALL store `expires_at` approximately N days after creation time.

#### Scenario: Seven-day invite

- **WHEN** a client posts `expires_in_days: 7`
- **THEN** the stored `expires_at` is about seven days after `created_at` (allowing small timezone/calendar skew)

### Requirement: No silent bulk rewrite of historical expiries

Existing invitation rows SHALL NOT be bulk-updated by this change unless Gabriel approves a verified data repair after read-only audit.

#### Scenario: Happy path ships without migration

- **WHEN** only the display/i18n fix is deployed
- **THEN** no database migration is required for correctness of new invites’ presentation
