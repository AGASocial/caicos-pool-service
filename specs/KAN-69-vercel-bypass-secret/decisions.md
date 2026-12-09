# KAN-69 — Decision log

ADR-style entries. All **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Single GitHub secret name

**Status:** Proposed

### Decision
Use only `VERCEL_AUTOMATION_BYPASS_SECRET` in Actions and docs. Do not introduce aliases without migrating references.

---

## ADR-002: Gabriel-only value handling

**Status:** Proposed

### Decision
Secret values are created/rotated by Gabriel in Vercel + GitHub. Specs and agents reference **names** only.

---

## ADR-003: Docs-first close if wiring already works

**Status:** Proposed

### Context
Playwright, workflow, and GitHub secret name already exist.

### Decision
Treat remaining work as verify + rotation runbook unless AC-1 fails.
