# health-check Specification

## Purpose
Expose a lightweight public health endpoint that verifies database reachability so a free external uptime monitor can alert operators when the admin portal cannot serve critical traffic.

## Requirements

### Requirement: Health endpoint reports database reachability

The admin portal SHALL expose `GET /api/health` that returns HTTP 200 with ok true when the primary database answers within a short timeout, and HTTP 503 with ok false when it does not. The response MUST NOT include secrets, customer data, or connection strings.

#### Scenario: Healthy database

- **WHEN** the database responds successfully to the health probe
- **THEN** the endpoint returns 200 and a JSON body with ok true and db indicating up

#### Scenario: Unhealthy database

- **WHEN** the database probe fails or times out
- **THEN** the endpoint returns 503 and a JSON body with ok false

### Requirement: Compatible with free uptime monitoring

The health endpoint SHALL be callable without authentication so a free uptime provider (recommended: UptimeRobot free tier) can poll it on a multi-minute interval and email the operator on confirmed failure.

#### Scenario: Unauthenticated poll succeeds when healthy

- **WHEN** an unauthenticated client requests `/api/health` while the database is up
- **THEN** the response is 200 without requiring a session cookie
