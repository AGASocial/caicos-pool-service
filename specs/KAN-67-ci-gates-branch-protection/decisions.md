# KAN-67 — Decision log

ADR-style entries. All **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Vercel preview as admin-portal build gate

**Status:** Proposed

### Context
Jira lists “build del admin-portal”. GHA does not currently run `next build`; Vercel does, and E2E waits for the preview.

### Options
1. Add required `next build` job in GHA.
2. Treat successful preview (wait-for-vercel) as the build gate.

### Decision
Option 2 (proposed), pending Gabriel question 1.

---

## ADR-002: Enable strict up-to-date on `develop`

**Status:** Proposed

### Decision
Set `required_status_checks.strict = true` so merges require an up-to-date branch with green checks.

---

## ADR-003: Require pull request; checks required; force push off

**Status:** Proposed

### Decision
Enable “Require a pull request before merging” with the existing status-check contexts. Keep allow_force_pushes disabled.

---

## ADR-004: Flake playbook over removing checks

**Status:** Proposed

### Decision
Document re-run failed jobs; never delete a required check to unblock a merge. Persistent flakes → fix or quarantine the test via PR, not settings bypass.
