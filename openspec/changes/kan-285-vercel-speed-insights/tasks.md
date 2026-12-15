# Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-285

## 1. Planning

- [x] 1.1 Historical SDD + OpenSpec proposal/design/specs for free Speed Insights only (ADR-005) — verify `openspec validate kan-285-vercel-speed-insights --strict` passes
- [ ] 1.2 Gabriel approves rescoped SDD — verify approval noted before implementation starts

## 2. Admin Speed Insights

- [ ] 2.1 Add `@vercel/speed-insights` only (no `@vercel/analytics`) to `admin-portal` — verify `package.json` / lockfile and that analytics package is absent
- [ ] 2.2 Mount `<SpeedInsights />` in `admin-portal/src/app/[locale]/layout.tsx` with production-oriented collection — verify layout import and no `<Analytics />`
- [ ] 2.3 If package supports `beforeSend`, add + unit-test redact helper for sensitive query/UUID paths — verify unit tests pass; else document N/A in as-built
- [ ] 2.4 Confirm `Navigation.tsx` / Settings nav unchanged — verify git diff excludes nav for analytics

## 3. Landing scripts

- [ ] 3.1 Add `/_vercel/speed-insights/script.js` to `landing-page/index.html` and `landing-page/es/index.html` — verify both files contain the script
- [ ] 3.2 Remove `/_vercel/insights/script.js` from all landing HTML that has it (index, privacy, terms, support, EN+ES) — verify `rg '_vercel/insights' landing-page` returns no matches
- [ ] 3.3 Confirm legal/support pages do not get Speed Insights scripts — verify only EN+ES index reference speed-insights

## 4. Ship

- [ ] 4.1 PR → develop → main; smoke `/login` and landing index — verify pages render without console errors from missing analytics
- [ ] 4.2 As-built notes + OpenSpec archive after merge — verify archive completes

## 5. Manual — Gabriel only (Vercel dashboard)

Do not automate. Agents must not change Vercel settings or production env vars.

- [ ] 5.1 Enable **Speed Insights** on `cadenza.app` — verify panel available in Vercel UI
- [ ] 5.2 Enable **Speed Insights** on `cadenza.web` — verify panel available
- [ ] 5.3 Confirm **Web Analytics stays off** on both projects — verify WA not enabled
- [ ] 5.4 After deploy + page views, confirm data in Speed Insights only — verify Usage shows SI events, not WA

## Workflow follow-up

- Archive `kan-285-vercel-speed-insights` after implementation PR merges and as-built is filled.
- Leave historical folder `specs/KAN-285-vercel-web-analytics-speed-insights/` as the SDD record (title rescoped; folder name retained).
