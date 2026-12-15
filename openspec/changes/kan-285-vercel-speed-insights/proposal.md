# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-285 · Related: ops / observability

Rescope approved direction (Gabriel, 2026-12-15): keep **only free** stats — Vercel **Speed Insights** free tier. Historical SDD: `specs/KAN-285-vercel-web-analytics-speed-insights/`.

## Why

Cadenza has no first-party Core Web Vitals / Real Experience Score in production. Web Analytics on Pro bills from the first event ($0.03 / 1K) and is unwanted for now. Free Speed Insights (10k events / rolling 30 days, pause past limit, no bill) matches “solo las cosas gratis.”

## What Changes

- Add `@vercel/speed-insights` and `<SpeedInsights />` to admin-portal root locale layout.
- Add `/_vercel/speed-insights/script.js` to landing EN+ES **index** HTML only.
- **Remove** existing `/_vercel/insights/script.js` (Web Analytics) from all landing HTML that currently loads it.
- Gabriel manually enables **Speed Insights** (not Web Analytics) on Vercel projects `cadenza.app` and `cadenza.web`.
- Do **not** add `@vercel/analytics` / `<Analytics />` (admin has none today).

### Non-goals

- Vercel Web Analytics (package, scripts, dashboard enablement).
- Speed Insights Plus / Web Analytics Plus.
- Agents changing Vercel dashboard or production env vars.
- New Cadenza menu items; mobile analytics; custom events; DB migrations.

### Cost / migration

- **Migration:** none.
- **Monthly cost:** $0 on free Speed Insights (collection pauses at 10k/30d; does not bill).

## Capabilities

### New Capabilities

- `vercel-speed-insights`: free-tier Speed Insights instrumentation for admin portal and marketing landing; explicit exclusion and cleanup of Web Analytics.

### Modified Capabilities

- _(none)_

## Impact

- `admin-portal` dependency + layout; `landing-page` static HTML scripts.
- Vercel dashboard: Gabriel enables Speed Insights only on `cadenza.app` and `cadenza.web`.
