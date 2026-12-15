# Spec Delta: technician-job-directions

## Purpose

Make the technician job detail DIRECTIONS control open an external maps/navigation experience for the property, with safe fallbacks when coordinates or address are missing.

## ADDED Requirements

### Requirement: DIRECTIONS is actionable

On job detail, DIRECTIONS SHALL be an interactive control that attempts to open maps for the loaded property.

#### Scenario: Property has coordinates
- **WHEN** the technician taps DIRECTIONS and the property has finite latitude and longitude
- **THEN** the app opens a maps URL targeting those coordinates

#### Scenario: Property has address only
- **WHEN** the technician taps DIRECTIONS and coordinates are missing but address is non-empty
- **THEN** the app opens a maps URL querying that address

#### Scenario: No coordinates and no address
- **WHEN** the technician taps DIRECTIONS and both coordinates and address are missing
- **THEN** the app shows an unavailable message and does not open an empty maps query

### Requirement: Open failures are visible

If `Linking.openURL` fails, the system SHALL show an error message (en/es) and remain on job detail.

#### Scenario: Maps cannot be opened
- **WHEN** opening the maps URL fails
- **THEN** the technician sees the open-failed copy and the job detail screen stays presented

### Requirement: No database migration

This capability SHALL NOT require schema changes; it uses property fields already loaded on job detail.

#### Scenario: Specs-approved implementation
- **WHEN** KAN-287 is implemented per the approved SDD
- **THEN** no shared-database migration is applied for directions
