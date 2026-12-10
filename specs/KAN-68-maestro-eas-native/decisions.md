# KAN-68 — Decision log

ADR-style entries. ADR-001..004 are **Proposed** (engineering) until Gabriel approves `spec.md`; ADR-005..009 are **PO decisions** (Cadenza, 2026-12-10) that settle them.

---

## ADR-001: Prefer sim-company tenant over shared QA company

**Status:** Proposed — confirmed by PO, see ADR-005

### Context
Playwright CI seeds/cleans the shared QA company. Maestro runs are long and local.

### Decision
Use `scripts/sim-company` tenant (`qa-sim-*`).

---

## ADR-002: Local Maestro ($0) is the release gate until EAS spend is approved

**Status:** Proposed — confirmed by PO, see ADR-006 and ADR-007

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

---

## ADR-005: Maestro uses the `qa-sim-*` tenant

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-001)

### Context
Playwright CI seeds/cleans the shared QA company; Maestro runs are long and local.

### Decision
`qa-sim-*` tenant. Never the shared `qa-tech@` QA company; never customer data.

---

## ADR-006: Simulator first ($0); no paid EAS

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-002)

### Options
1. Paid EAS Maestro / device cloud.
2. Local Mac + Simulator.

### Decision
Option 2. Simulator first ($0). No paid EAS and no EAS Workflow. The official gate is the Mac plus Simulator.

### Consequences
- Positive: $0; no new vendor surface.
- Negative: the gate depends on one Mac; no cloud device coverage.

---

## ADR-007: Gate = checklist + local wrapper that blocks `eas submit`; a person submits

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
A checklist alone can be skipped; automatic submit is out of scope.

### Decision
A release checklist plus a local wrapper that blocks `eas submit` if the last Maestro run failed (or has no result). The wrapper never submits; a person still does the submit.

### Consequences
- Positive: cheap hard stop against submitting on red.
- Negative: only protects submits that go through the wrapper.

---

## ADR-008: Simulator photo path = gallery photos + overlay count; live camera best effort

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
Simulator cannot reliably drive the live camera.

### Decision
On Simulator, gallery photos plus the overlay count are the accepted path. Live camera is best effort and its result is documented; it does not fail the gate.

### Consequences
- Positive: stable gate on Simulator.
- Negative: real camera capture is not release-gated.

---

## ADR-009: Artifacts local only, never in CI

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-004)

### Decision
Maestro screenshots/video stay local (external volume); Maestro does not run in CI.
