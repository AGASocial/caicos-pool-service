# KAN-285 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-285

## Planning

- [x] 1.1 SDD `specs/KAN-285-vercel-web-analytics-speed-insights/{spec,plan,decisions,tasks}.md`
- [x] 1.2 Confirm Vercel team plan via CLI (`agasocial` = Pro) and cite official limits docs with dates
- [ ] 1.3 **Gabriel approves this spec** (cost posture: no Plus; beforeSend redact; landing scripts)

## Implementation (after approval — not this branch)

- [ ] 2.1 Add `@vercel/analytics` + `@vercel/speed-insights` to `admin-portal` (AC-1)
- [ ] 2.2 Mount `<Analytics />` + `<SpeedInsights />` in `admin-portal/src/app/[locale]/layout.tsx` (AC-1)
- [ ] 2.3 Implement + unit-test URL redact / `beforeSend` (AC-2)
- [ ] 2.4 Production-oriented mode; optional `sampleRate` documented (AC-UX / cost)
- [ ] 2.5 Landing EN+ES: keep insights script; add `/_vercel/speed-insights/script.js` (AC-3)
- [ ] 2.6 Confirm no `Navigation.tsx` / Settings nav changes (AC-UX-2)
- [ ] 2.7 PR → develop → main; smoke `/login` and landing HTML
- [ ] 2.8 As-built + PR links; Status → Built

## Manual — Gabriel only (Vercel dashboard)

Do **not** automate these. Agents must not change Vercel project settings.

- [ ] 3.1 **cadenza.app** (admin.cadenzaops.com): enable **Web Analytics** in the Vercel project dashboard
- [ ] 3.2 **cadenza.app**: enable **Speed Insights** in the Vercel project dashboard
- [ ] 3.3 **cadenza.web** (www.cadenzaops.com): enable **Web Analytics** (may already be on — confirm)
- [ ] 3.4 **cadenza.web**: enable **Speed Insights**
- [ ] 3.5 (Recommended) Team **agasocial** → Spend Management alert for Observability / Analytics usage
- [ ] 3.6 After production deploy + a few page views, confirm data appears in both project panels

## Explicitly out of this docs commit

- [ ] ~~npm install / layout edits~~ — implementation later
- [ ] ~~Enable Analytics/Speed Insights in Vercel UI~~ — Gabriel only (3.x)
- [ ] ~~Web Analytics Plus / Speed Insights Plus~~ — not recommended (ADR-002)
