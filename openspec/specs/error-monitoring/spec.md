# error-monitoring Specification

## Purpose
Capture production errors from the admin portal and technician app into a free Sentry org, with PII scrubbing, bilingual error boundaries, email alerts, and gradual logging on critical paths — without paid plans or customer emails.

## Requirements

### Requirement: Capture errors with release and environment

The system SHALL send unhandled and explicitly captured exceptions from the admin portal (client, server, edge, API routes including Stripe webhook) and the technician app to Sentry, tagging each event with a git-SHA release and an environment of production, develop, or preview.

#### Scenario: API exception is reported with metadata

- **WHEN** a production API route throws or captures an exception while Sentry is configured
- **THEN** an event is created in the admin Sentry project with release and environment set

#### Scenario: Missing DSN does not break requests

- **WHEN** Sentry DSN environment variables are unset
- **THEN** the application continues to serve requests and errors still go to the local console logger

### Requirement: Scrub PII and limit user context

The system MUST attach at most user id, company id, and role to Sentry scope. The system MUST strip emails, names, addresses, access codes, payment payloads, Authorization headers, cookies, and request bodies that may contain secrets before send.

#### Scenario: Synthetic event loses sensitive fields

- **WHEN** a test builds an event containing email, Authorization, and a payment-like body
- **THEN** after scrubbing those fields are absent from the payload that would be sent

#### Scenario: Authenticated scope is ids only

- **WHEN** an authenticated user triggers a captured error
- **THEN** Sentry user/context includes id and company_id and role only

### Requirement: Stay within free Developer quota defaults

Production configuration SHALL disable Session Replay and SHALL set tracing sample rate to zero (or ≤1% only if explicitly enabled for a debug window). Error sampling MAY be reduced if projected monthly volume would exceed the free 5,000-error cap.

#### Scenario: Default production config disables replays and tracing

- **WHEN** the production Sentry config is loaded
- **THEN** replay sample rates are zero and tracesSampleRate is zero

### Requirement: Critical-path logger dual-writes

Critical billing, webhook, auth, dispatch/jobs, and ops-agent failure paths SHALL log via a shared helper that both writes to the console and captures to Sentry when configured. The system SHALL NOT require replacing every existing console.error call in the first delivery.

#### Scenario: Stripe webhook failure is captured

- **WHEN** the Stripe webhook handler records a failure through the helper
- **THEN** Sentry receives a capture (or no-op if DSN missing) in addition to console output

### Requirement: Bilingual error boundaries with retry and error id

Admin portal SHALL provide a root global error UI and a route-level error UI; the technician app SHALL provide a root error boundary. Each MUST show a friendly en/es message, a retry action, and an error id when available, without exposing stack traces to end users. No new admin sidebar menu item SHALL be added for this capability.

#### Scenario: Route error shows retry and id

- **WHEN** a dashboard route throws during render
- **THEN** the user sees the localized error title, a retry control, and an error id string when one exists

#### Scenario: Mobile boundary recovers

- **WHEN** a technician screen throws inside the root boundary
- **THEN** the user sees a localized message and can retry without reinstalling the app

### Requirement: Email alerts for production issues

The operations owner SHALL receive email alerts for new issues, regressions, and error spikes in production, plus a weekly digest. Slack integrations are out of scope while on the free Developer plan without third-party integrations.

#### Scenario: Alert policy is documented and assigned

- **WHEN** Gabriel configures Sentry alert rules per the SDD
- **THEN** new issue, regression, spike, and weekly digest notify his email only
