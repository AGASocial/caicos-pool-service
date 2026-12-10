# Tasks: KAN-274 en_route jobs

## 1. Planning

- [x] 1.1 Inventory: `database.types.ts`, `jobStatusDisplay.ts`, `JobCardFooter.tsx`, `(tabs)/index.tsx` overdue query, `calendar.tsx`, `job/[id].tsx`, DB migration
- [x] 1.2 Proposal, design (UX analysis + ADR-001..003), delta spec `technician-job-status`
- [x] 1.3 Gabriel approves the proposal (10 Dec 2026)

## 2. Implementation

- [x] 2.1 Add `en_route` to `ServiceJob['status']`
- [x] 2.2 `OPEN_JOB_STATUSES` in `jobStatusDisplay.ts`; `isJobActionable`, `isJobOpen` and `jobStatusLabelKey` handle `en_route`
- [x] 2.3 `JobCardFooter`: "On the way" badge plus Start service for `en_route`
- [x] 2.4 Overdue query uses `OPEN_JOB_STATUSES`
- [x] 2.5 en/es `jobs.statusEnRoute`

## 3. Tests

- [x] 3.1 Unit tests `lib/__tests__/jobStatusDisplay.test.ts` (Node test runner, `npm run test:unit`; the technician app has no Jest): `en_route` is actionable and open, not closed for the day, label key `jobs.statusEnRoute`
- [x] 3.2 `JobCardFooter` with `en_route` shows the badge (`testID=job-card-en-route`) and Start service: checked in 3.5, since there is no React Native test harness
- [x] 3.3 i18n parity for `jobs` keys (in the same test file)
- [x] 3.4 `tsc --noEmit` clean; 5/5 unit tests pass
- [x] 3.5 iOS Simulator, Release build (QA Sim Pools tech1, 10 Dec 2026): On My Way hides itself on detail; today's card and the overdue Dec 8 card show On the way / En camino + Start service. Test jobs restored to pending afterwards

## 4. Ship

- [ ] 4.1 PR to `develop` with screenshot
- [ ] 4.2 After merge: archive the change, move KAN-274 to Done
