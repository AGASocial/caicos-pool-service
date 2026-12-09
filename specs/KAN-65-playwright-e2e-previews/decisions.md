# KAN-65 — Decision log

ADR-style entries. All **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Narrow CI Playwright allowlist

**Status:** Proposed

### Context
~25 spec files exist under `admin-portal/e2e/`. Running all on every PR would burn Actions minutes and amplify flakes. Current workflow already limits to `full-flow` + billing specs.

### Options
1. Require all `e2e/*.spec.ts` in CI.
2. Keep a short allowlist; feature specs local unless critical.

### Decision
Option 2 (proposed): `full-flow` + billing-* required; others local / optional.

### Consequences
- Positive: faster, stabler required check.
- Negative: some feature regressions only caught locally — acceptable if authors run their ticket’s spec.

---

## ADR-002: Seed-backed data for core flow; light UI smoke for lists

**Status:** Proposed

### Context
Jira lists properties/routes/job assignment. Seed already creates those for the QA company. Full UI create flows are slower and brittle.

### Options
1. Full UI create/assign in CI.
2. Seed data + optional authenticated list smoke.

### Decision
Option 2 (proposed), pending Gabriel question 1.

---

## ADR-003: E2E never targets production

**Status:** Proposed

### Decision
Default base URL is Vercel **preview** in CI and localhost/Development locally. Production URL is not a Playwright default and must not be used for QA automation.

---

## ADR-004: Video out of scope for this ticket

**Status:** Proposed

### Decision
CI keeps `video: off` unless `PLAYWRIGHT_VIDEO=on`. Large-feature MP4 process is KAN-150. KAN-65 DoD is screenshots/artifacts + PR comment.
