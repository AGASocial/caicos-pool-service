# KAN-68 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-68 |
| **Status** | Proposed |

Docs first. Prefer extending **existing** `scripts/sim-company` Maestro toolkit over greenfield.

## Approach

1. Gap analysis vs Jira: camera, stamp assert, GPS — add Maestro steps + testIDs if needed.
2. Codify release gate in docs (+ optional submit wrapper).
3. EAS Workflow only after Gabriel OK on cost; until then local Simulator is official.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| Technician app | testIDs only if missing (minimal) |
| Maestro flows | Extend `scripts/sim-company/maestro/` |
| EAS | Optional workflow later |
| Docs | `docs/QA.md`, technician release notes |
| Admin UI | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Paid EAS surprise | Local-first ADR |
| QA company collision with Playwright | Prefer sim tenant |
| Simulator camera | Device profile or documented limit |
| Disk full | Artifacts on `/Volumes/extension` |

## Test plan

- Run `technician-day.sh` / suite on Simulator after flow changes.
- Manual confirm stamp + GPS once on device if required.

## Rollout

- Spec approval → flow/docs PR → gate in release process → optional EAS later. No migration. No prod Vercel env.
