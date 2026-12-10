# KAN-68 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-68

> Status: **PO-reviewed — pending Gabriel's approval for code.** Docs-only on this branch.

## Docs (this branch)

- [x] Inventory sim-company Maestro, photoOverlay, eas.json, QA.md native section
- [x] Spec / plan / decisions / tasks
- [x] PO answers recorded (questions 1–5; ADR-005..009), AC-7..8 added
- [ ] **Gabriel approves `spec.md`** (final go for code)

## Implementation (only after approval)

- [ ] Extend Maestro flows for gallery photos + overlay count / GPS gaps against the `qa-sim-*` tenant
- [ ] Try live camera on Simulator (best effort); document the outcome and limits
- [ ] Document release gate (no ASC submit without Maestro green)
- [ ] Release checklist + local wrapper that blocks `eas submit` if the last Maestro run failed (person still submits)
- [ ] No paid EAS / no EAS Workflow
- [ ] Artifacts on `/Volumes/extension` (or configured external root)
- [ ] PR → `develop`; fill As built; set Built
- [ ] No migration; no admin menu; no customer data
