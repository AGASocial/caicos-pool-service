# KAN-68 — Decision log

ADR-style entries. All **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Prefer sim-company tenant over shared QA company

**Status:** Proposed

### Context
Playwright CI seeds/cleans the shared QA company. Maestro runs are long and local.

### Decision
Use `scripts/sim-company` tenant (`qa-sim-*`) unless Gabriel insists on `qa-tech@cadenzaops.com`.

---

## ADR-002: Local Maestro ($0) is the release gate until EAS spend is approved

**Status:** Proposed

### Decision
Document and enforce a local Simulator Maestro gate first. Add EAS Maestro Workflow only after explicit cost approval.

---

## ADR-003: Extend existing Maestro suite; minimal app changes

**Status:** Proposed

### Decision
Build on `scripts/sim-company/maestro/` + `technician-day.sh`. Only add `testID`s in the technician app when selectors are unstable.

---

## ADR-004: Artifacts off the internal disk

**Status:** Proposed

### Decision
Large recordings/screenshots default to `/Volumes/extension/…` (or existing `QA_SIM_OUTPUT_ROOT` on external storage), not the nearly full internal volume.
