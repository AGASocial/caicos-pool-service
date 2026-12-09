# KAN-65 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-65

> Status: **Proposed — awaiting Gabriel's approval.** Docs-only on this branch.

## Docs (this branch)

- [x] Inventory existing `e2e-qa.yml`, `playwright.config.ts`, `full-flow.spec.ts`, CI allowlist
- [x] Spec / plan / decisions / tasks
- [ ] **Gabriel approves `spec.md`** (questions 1–5)

## Implementation (only after approval)

- [ ] Update `docs/QA.md`: CI allowlist, flake playbook, pointer to KAN-150 video rule, “never prod”
- [ ] Optional: Properties/Routes authenticated smoke if Gabriel chooses beyond seed-backed
- [ ] Confirm workflow still fails (not skips) when preview wait fails
- [ ] Coordinate required check names with KAN-67; bypass secret with KAN-69
- [ ] Small PR → `develop` if code/docs changes; fill As built; set Built
- [ ] No migration; no new menu items; no production E2E
