# technician-job-status Specification

## Purpose

TBD - created by archiving change kan-274-en-route-jobs. Update Purpose after archive.

## Requirements

### Requirement: en_route is a known job status
The technician app SHALL treat `en_route` as a valid `cadenza_service_jobs.status` value alongside `pending`, `in_progress`, `completed`, `skipped` and `cancelled`.

#### Scenario: Typed status includes en_route
- **WHEN** the app reads a job whose status is `en_route`
- **THEN** the job is typed and handled as `en_route`, not treated as an unknown value or as `pending`

### Requirement: en_route jobs can be continued from the list
A job in `en_route` SHALL be actionable from the jobs list, showing an "On the way" status and the Start service action.

#### Scenario: Card for an en_route job
- **WHEN** today's list shows a job with status `en_route`
- **THEN** the card offers the Start service action
- **AND** the card shows the label "On the way" (en) / "En camino" (es), never "Pending"

#### Scenario: Opening an en_route job
- **WHEN** the technician opens an `en_route` job
- **THEN** the On My Way button is hidden and Start service is shown

### Requirement: en_route jobs count as open and overdue
A job in `en_route` SHALL count as open for indicators and SHALL appear in the overdue list when its scheduled date is before today.

#### Scenario: Overdue en_route job
- **WHEN** a job assigned to the technician is `en_route` with a scheduled date before today
- **THEN** it appears in the overdue section of the jobs tab

#### Scenario: Calendar dot
- **WHEN** a day has an `en_route` job
- **THEN** the calendar counts it as open for that day, not as done
