# Design

## Context

See `proposal.md` and `specs/KAN-68-maestro-eas-native/` (PO ADR-005..009). Existing suite: `scripts/sim-company/maestro/` + `technician-day.sh` against tenant `qa-sim-*` (QA Sim Pools). Bundle id `social.aga.cadenza`. Gallery photos today skip `PhotoWithOverlay` (camera-only stamp); Simulator camera is unreliable.

## Goals / Non-Goals

**Goals:**
- One local command runs the full Maestro suite → JUnit + screenshots.
- Release gate = checklist + wrapper that refuses `eas submit` when last Maestro result failed/missing.
- Exploratory checklist + exploratory prompt for a Simulator pass.
- Minimal `testID`s; rebuild Release simulator `.app` only as needed.

**Non-Goals:**
- Paid EAS / CI Maestro / automatic submit.
- Product bug fixes discovered by the suite (report in bug format).
- Changing gallery stamp product behavior in this change (assert photo count + document camera/overlay limits; live camera best effort).

## UX analysis

N/A new product UI. Tests use existing technician screens. No admin menu items.

## Decisions

### ADR-D1: Extend `scripts/sim-company/maestro/` (not a new tree)

**Options:** (a) `technician-app/maestro/`, (b) extend sim-company.  
**Decision:** (b) — credentials, seed, and runner already live there.  
**Consequences:** Suite stays tenant-safe; `docs/QA.md` points at sim-company commands.

### ADR-D2: Official gate = Mac + Simulator; wrapper blocks submit

Matches PO ADR-006/007. Wrapper records/reads last-run marker under `QA_SIM_OUTPUT_ROOT`; never calls `eas submit` itself. Wire into `scripts/publish-technician-app.sh` before submit.

### ADR-D3: Overlay assertion without changing gallery product path

Gallery does not burn the stamp today. Suite asserts attached photo count via `job-photos-count` / thumbs; documents live-camera + stamp limits. Optional best-effort `job-take-photo` attempt does not fail the gate.

### ADR-D4: No video in the default suite command

User request for this PR: screenshots + JUnit only. `technician-day.sh` gains `--no-video` (default on for `npm run qa:ios`).

### ADR-D5: Artifacts on external volume

Default/prefer `QA_SIM_OUTPUT_ROOT` on `/Volumes/extension` (PO ADR-009).

## Risks / Trade-offs

| Risk | Mitigation |
|------|------------|
| Simulator camera flaky | Best effort; gallery path is the gate |
| Device name drift (no "iPhone 17 Pro") | Default to available device (e.g. iPhone 17 Pro Max); `--device` override |
| Stale `.app` missing new testIDs | Rebuild Release simulator after testID changes |
| Wrapper bypassed | Docs + checklist; only protects wrapper path |

## Migration Plan

Ship via PR → `develop`. No DB/Vercel. Rollback: revert PR; release process falls back to manual checklist.

## Open Questions

None material — PO answers recorded in `specs/KAN-68-maestro-eas-native/decisions.md`.

## Rollback

Delete or revert the Maestro/docs/wrapper commits; prior `technician-day.sh` day flows remain usable.


## Post-merge

- PR: https://github.com/AGASocial/caicos-pool-service/pull/128
- develop: b1fe62d
- main release: 94ce2f8
