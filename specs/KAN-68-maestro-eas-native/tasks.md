# KAN-68 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-68

> Status: **Approved by Gabriel 14 Dec 2026** — implementation in progress on `feat/kan-68-maestro-full-suite`.

## Docs (this branch)

- [x] Inventory sim-company Maestro, photoOverlay, eas.json, QA.md native section
- [x] Spec / plan / decisions / tasks
- [x] PO answers recorded (questions 1–5; ADR-005..009), AC-7..8 added
- [x] **Gabriel approves `spec.md`** (14 Dec 2026)

## Implementation (only after approval)

- [x] Extend Maestro flows for gallery photos + overlay count / GPS gaps against the `qa-sim-*` tenant
- [x] Try live camera on Simulator (best effort); document the outcome and limits (`maestro/LIVE-CAMERA.md`)
- [x] Document release gate (no ASC submit without Maestro green)
- [x] Release checklist + local wrapper that blocks `eas submit` if the last Maestro run failed (person still submits)
- [x] No paid EAS / no EAS Workflow
- [x] Artifacts on `/Volumes/extension` (or configured external root)
- [ ] PR → `develop`; fill As built; set Built
- [x] No migration; no admin menu; no customer data
