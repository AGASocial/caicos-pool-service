# Tasks: KAN-274 en_route jobs

## 1. Planning

- [x] 1.1 Inventory: `database.types.ts`, `jobStatusDisplay.ts`, `JobCardFooter.tsx`, `(tabs)/index.tsx` overdue query, `calendar.tsx`, `job/[id].tsx`, DB migration
- [x] 1.2 Proposal, design (UX analysis + ADR-001..003), delta spec `technician-job-status`
- [ ] 1.3 Gabriel approves the proposal

## 2. Implementation

- [ ] 2.1 Add `en_route` to `ServiceJob['status']`
- [ ] 2.2 `OPEN_JOB_STATUSES` in `jobStatusDisplay.ts`; `isJobActionable`, `isJobOpen` and `jobStatusLabelKey` handle `en_route`
- [ ] 2.3 `JobCardFooter`: "On the way" badge plus Start service for `en_route`
- [ ] 2.4 Overdue query uses `OPEN_JOB_STATUSES`
- [ ] 2.5 en/es `jobs.statusEnRoute`

## 3. Tests

- [ ] 3.1 Jest `jobStatusDisplay`: `en_route` is actionable and open, not closed for the day, label key `jobs.statusEnRoute`
- [ ] 3.2 Jest `JobCardFooter`: `en_route` renders the badge and Start service
- [ ] 3.3 i18n parity for the new key
- [ ] 3.4 `tsc` and lint clean; full technician-app Jest passes
- [ ] 3.5 Maestro on iOS Simulator (QA Sim Pools): On My Way → back → card shows On the way + Start service; screenshot

## 4. Ship

- [ ] 4.1 PR to `develop` with screenshot
- [ ] 4.2 After merge: archive the change, move KAN-274 to Done
