# Spec Delta

## Purpose

Provides free-tier Vercel Speed Insights (Core Web Vitals / RES) for the admin portal and marketing landing without enabling billable Web Analytics.

## ADDED Requirements

### Requirement: Admin portal collects Speed Insights only

The admin portal SHALL load free-tier Speed Insights on production document loads and SHALL NOT load Vercel Web Analytics packages or components.

#### Scenario: Speed Insights present without Web Analytics

- **WHEN** a production admin locale layout renders
- **THEN** Speed Insights collection is active for that document and no Web Analytics client component or package is present

#### Scenario: Local or preview does not burn free quota by default

- **WHEN** the admin app runs outside production collection mode
- **THEN** Speed Insights does not consume the shared free event pool for routine local/preview browsing (production-oriented configuration)

### Requirement: Landing index collects Speed Insights

The marketing landing EN and ES index pages SHALL include the Vercel Speed Insights script and SHALL NOT include the Web Analytics insights script.

#### Scenario: EN and ES index have Speed Insights only

- **WHEN** `landing-page/index.html` or `landing-page/es/index.html` is served
- **THEN** the page loads `/_vercel/speed-insights/script.js` and does not load `/_vercel/insights/script.js`

### Requirement: Landing Web Analytics scripts removed

Every landing HTML page that previously loaded the Web Analytics insights script SHALL no longer include that script so Pro Web Analytics events are not generated from marketing HTML.

#### Scenario: Legal and support pages have no insights script

- **WHEN** privacy, terms, or support HTML (EN or ES) is inspected
- **THEN** `/_vercel/insights/script.js` is absent

### Requirement: No Cadenza navigation for vitals

Speed Insights data SHALL be viewed only in the Vercel project dashboard. The admin portal SHALL NOT add a sidebar or Settings navigation item for analytics or vitals.

#### Scenario: Navigation unchanged

- **WHEN** implementation for this change is complete
- **THEN** `Navigation.tsx` and Settings nav are unmodified for analytics/vitals entry points

### Requirement: Free-tier limits documented in ops checklist

Implementation and ops tasks SHALL assume free Speed Insights (10,000 events over the rolling last 30 days, shared across the team): past the limit, collection pauses and does not bill; sites keep running.

#### Scenario: Pause does not take sites down

- **WHEN** team Speed Insights usage meets or exceeds the free rolling limit
- **THEN** collection may pause while admin and landing sites continue to serve normally with no Speed Insights overage charge

### Requirement: Dashboard enablement is manual

Enabling Speed Insights in the Vercel project dashboard for `cadenza.app` and `cadenza.web` SHALL be a manual Gabriel-owned step. Agents and CI SHALL NOT change Vercel dashboard settings or production environment variables for this change. Web Analytics SHALL NOT be enabled as part of this change.

#### Scenario: Spec lists Gabriel-only enablement

- **WHEN** the change tasks are reviewed
- **THEN** Speed Insights enablement appears as Gabriel-only manual tasks and Web Analytics enablement is absent or explicitly forbidden
