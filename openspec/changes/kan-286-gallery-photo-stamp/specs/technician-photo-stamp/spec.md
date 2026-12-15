# Spec Delta: technician-photo-stamp

## Purpose

Ensure technician visit proof photos attached from the device gallery receive the same burned-in date/time (and address when available) stamp as camera captures, plus a clear gallery source mark — without removing gallery or requiring a database migration.

## ADDED Requirements

### Requirement: Gallery attach burns overlay before save list

On the service job photo flow and the can't-service photo flow, when the technician picks one or more library images, the system SHALL burn timestamp and address overlay into each image (via the existing overlay capture pipeline) before adding that image to the report photo list.

#### Scenario: Single gallery photo on in-progress job
- **WHEN** the technician starts a visit and chooses From Gallery with one image and stamp capture succeeds
- **THEN** the photo list gains one item whose file bytes include the burned-in timestamp and a Gallery/Galería source line

#### Scenario: Stamp capture fails
- **WHEN** overlay capture fails for a gallery asset
- **THEN** the system SHALL NOT silently add an unstamped URI as a successful attach and SHALL show an error the technician can act on

### Requirement: Address fallback without blocking gallery

The gallery stamp SHALL use current device location reverse-geocode when location permission is granted; when location is denied or unavailable, the system SHALL still stamp using the visit property address when that address is present, and SHALL still allow gallery attach with timestamp + Gallery line when neither address source is available.

#### Scenario: Location permission denied with property address
- **WHEN** location is denied and the job property has a non-empty address
- **THEN** the burned-in overlay includes that property address (and timestamp + Gallery line)

### Requirement: Gallery remains available for proof and Simulator gate

The system SHALL keep a From Gallery control on the visit photo flow so Simulator Maestro and field fallback continue to work. Completing a visit SHALL continue to require at least one photo; stamped gallery photos SHALL satisfy that rule.

#### Scenario: Gallery-only completion
- **WHEN** the technician attaches only stamped gallery photos and meets other complete validations
- **THEN** Complete & Save Report is allowed with respect to the photo-count rule

### Requirement: No schema change required for v1

v1 SHALL NOT require a new `photo_source` (or similar) column on `cadenza_report_photos`; the burned-in Gallery line is the source marker for humans viewing the image.

#### Scenario: Implementation without migration
- **WHEN** KAN-286 is implemented per the approved SDD
- **THEN** the change ships without applying a shared-database migration for photo source
