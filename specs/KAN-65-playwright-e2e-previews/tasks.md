# KAN-65 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-65

> Status: **PO-reviewed — pending Gabriel's approval for code.** Docs-only on this branch.

## Docs (this branch)

- [x] Inventory existing `e2e-qa.yml`, `playwright.config.ts`, `full-flow.spec.ts`, CI allowlist
- [x] Spec / plan / decisions / tasks
- [x] PO answers recorded (questions 1–5; ADR-005..009), AC-8..11 added
- [ ] **Gabriel approves `spec.md`** (final go for code)

## Implementation (only after approval)

- [ ] Update `docs/QA.md`: CI allowlist (`full-flow` + `billing-*`), flake playbook, pointer to KAN-150 video rule, “never prod” default, `skipped` not in CI
- [ ] Add Properties + Routes list smoke with signed-in session (seed data; no UI create/assign) — AC-8
- [ ] Confirm workflow still fails (not skips) when preview wait fails
- [ ] Coordinate required check names with KAN-67; bypass secret with KAN-69
- [ ] Small PR → `develop`; fill As built; close ticket as gaps-and-docs; set Built
- [ ] No migration; no new menu items; no production E2E
