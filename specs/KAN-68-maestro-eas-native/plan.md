# KAN-68 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-68 |
| **Status** | PO-reviewed — pending Gabriel's approval for code |

Docs first. Prefer extending **existing** `scripts/sim-company` Maestro toolkit over greenfield.

## Approach

1. Gap analysis vs Jira: gallery photos + overlay count assert, GPS, live camera as best effort — add Maestro steps + testIDs if needed; target the `qa-sim-*` tenant.
2. Codify release gate in docs: release **checklist** + a **local wrapper** that blocks `eas submit` if the last Maestro run failed (a person still submits).
3. No paid EAS and no EAS Workflow; the Mac + Simulator is the official gate.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| Technician app | testIDs only if missing (minimal) |
| Maestro flows | Extend `scripts/sim-company/maestro/` |
| EAS | None (no paid EAS, no workflow) |
| Release tooling | Local wrapper script that refuses `eas submit` when the last Maestro result failed/missing |
| Docs | `docs/QA.md`, technician release notes: checklist, wrapper usage, live-camera notes |
| Admin UI | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Paid EAS surprise | No paid EAS (ADR-006) |
| QA company collision with Playwright | Prefer sim tenant |
| Simulator camera | Gallery photos + overlay count accepted; live camera best effort, documented (ADR-008) |
| Wrapper bypassed | Checklist + docs; wrapper only guards its own path (ADR-007) |
| Disk full | Artifacts on `/Volumes/extension` |

## Test plan

- Run `technician-day.sh` / suite on Simulator after flow changes.
- Wrapper: failed/missing/passed last-run cases.
- Live camera attempt on Simulator documented (best effort).

## Rollout

- Spec approval → flow/docs/wrapper PR → gate in release process. No EAS spend. No migration. No prod Vercel env.
