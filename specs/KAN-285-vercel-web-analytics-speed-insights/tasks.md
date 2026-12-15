# KAN-285 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-285

## Planning

- [x] 1.1 SDD `specs/KAN-285-vercel-web-analytics-speed-insights/{spec,plan,decisions,tasks}.md`
- [x] 1.2 Confirm Vercel team plan via CLI (`agasocial` = Pro) and cite official limits docs with dates
- [x] 1.3 Rescope to free Speed Insights only (ADR-005, 2026-12-15); OpenSpec change `kan-285-vercel-speed-insights`
- [ ] 1.4 **Gabriel approves this rescoped spec** (free Speed Insights only; remove landing Web Analytics scripts; no Plus)

## Implementation (after approval — not this branch)

- [ ] 2.1 Add `@vercel/speed-insights` to `admin-portal` — **do not** add `@vercel/analytics` (AC-1)
- [ ] 2.2 Mount `<SpeedInsights />` in `admin-portal/src/app/[locale]/layout.tsx` (AC-1)
- [ ] 2.3 Implement + unit-test route redact / `beforeSend` when package supports it (AC-2); else document N/A
- [ ] 2.4 Production-oriented collection; document optional `sampleRate` (AC-UX / cost)
- [ ] 2.5 Landing EN+ES index: add `/_vercel/speed-insights/script.js` (AC-3)
- [ ] 2.6 **Remove** `/_vercel/insights/script.js` from all landing HTML that has it (index, privacy, terms, support, EN+ES) (AC-4)
- [ ] 2.7 Confirm no `Navigation.tsx` / Settings nav changes (AC-UX-2)
- [ ] 2.8 Confirm admin-portal still has no `@vercel/analytics` / `<Analytics />` (AC-1)
- [ ] 2.9 PR → develop → main; smoke `/login` and landing HTML
- [ ] 2.10 As-built + PR links; Status → Built

## Manual — Gabriel only (Vercel dashboard)

Do **not** automate these. Agents must not change Vercel project settings or production environment variables.

- [ ] 3.1 **cadenza.app** (admin.cadenzaops.com): enable **Speed Insights** in the Vercel project dashboard
- [ ] 3.2 **cadenza.web** (www.cadenzaops.com): enable **Speed Insights**
- [ ] 3.3 Confirm **Web Analytics is not enabled** (or remains off) on both projects — do **not** turn it on
- [ ] 3.4 (Recommended) Team **agasocial** → Spend Management alert for Observability usage
- [ ] 3.5 After production deploy + a few page views, confirm data appears in **Speed Insights** panels only

## Explicitly out of this docs commit

- [ ] ~~npm install / layout / HTML edits~~ — implementation later
- [ ] ~~Enable Speed Insights in Vercel UI~~ — Gabriel only (3.x)
- [ ] ~~Web Analytics / `@vercel/analytics` / insights scripts~~ — out of scope (ADR-005)
- [ ] ~~Web Analytics Plus / Speed Insights Plus~~ — not recommended (ADR-002 / ADR-005)
