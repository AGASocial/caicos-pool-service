# Proposal

Jira: https://agasocial.atlassian.net/browse/KAN-288 · Epic KAN-28 · Related: KAN-68; FEATURE-TECHNICIAN-APP end-of-day narrative

## Why

Technicians only see “Daily Progress N of N” after finishing the route. Older product narrative expected an end-of-day wrap-up; Maestro and the QA checklist currently treat the progress card as a proxy for close-day.

## What Changes

- Add a Close day flow on the Jobs tab: summary of completed/skipped/open, confirm, success.
- Prefer **no** migration — local acknowledgment; job statuses remain source of truth for the office (Live Status Board / Jobs).
- **No** new admin-portal menu items.
- Update Maestro `04-close-day` and `docs/qa/app-tecnico.md` §8.

### Non-goals

- Bulk-skip remaining jobs; payroll changes; new admin nav; applying optional day_closures SQL from this docs branch; app code on this branch.

### Cost / migration

- **Migration:** none (recommended). Optional deferred table SQL in `specs/KAN-288-close-day/plan.md` under Gabriel BD approval.
- **Monthly cost:** $0.

## Capabilities

### New Capabilities

- `technician-close-day`: end-of-day summary and confirmation on the technician Jobs tab.

### Modified Capabilities

- _(none)_

## Impact

- Technician Jobs tab UI + Maestro close-day flow; admin unchanged except documented use of existing boards.
- Gabriel approves SDD before implementation.
