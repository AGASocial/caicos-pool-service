# KAN-65 — Decision log

ADR-style entries. ADR-001..004 are **Proposed** (engineering) until Gabriel approves `spec.md`; ADR-005..009 are **PO decisions** (Cadenza, 2026-12-10) that settle them.

---

## ADR-001: Narrow CI Playwright allowlist

**Status:** Proposed — confirmed by PO, see ADR-006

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

**Status:** Proposed — confirmed by PO, see ADR-005

### Context
Jira lists properties/routes/job assignment. Seed already creates those for the QA company. Full UI create flows are slower and brittle.

### Options
1. Full UI create/assign in CI.
2. Seed data + optional authenticated list smoke.

### Decision
Option 2 (proposed); settled by PO in ADR-005.

---

## ADR-003: E2E never targets production

**Status:** Proposed — confirmed by PO, see ADR-009

### Decision
Default base URL is Vercel **preview** in CI and localhost/Development locally. Production URL is not a Playwright default and must not be used for QA automation.

---

## ADR-004: Video out of scope for this ticket

**Status:** Proposed

### Decision
CI keeps `video: off` unless `PLAYWRIGHT_VIDEO=on`. Large-feature MP4 process is KAN-150. KAN-65 DoD is screenshots/artifacts + PR comment.

---

## ADR-005: CI = seed data + light Properties/Routes list smoke; no UI create/assign

**Status:** Accepted — PO (Cadenza), 2026-12-10 (settles ADR-002)

### Context
Jira lists properties/routes/job assignment. Seed already creates them for the QA company; UI create/assign is slower and brittle.

### Decision
In CI: seed data plus a light smoke test that opens the Properties and Routes lists with a signed-in session. No creating or assigning through the UI.

### Consequences
- Positive: catches broken list pages/auth without brittle forms.
- Negative: create/assign regressions are only caught locally.

---

## ADR-006: Keep the current CI allowlist (`full-flow` + `billing-*`)

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-001)

### Decision
The CI list stays `full-flow` and `billing-*`. Everything else runs locally or by `workflow_dispatch`.

### Consequences
- Positive: bounded CI minutes and flake surface.
- Negative: feature specs rely on authors running them locally.

---

## ADR-007: Close KAN-65 as a gaps-and-docs ticket

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
The pipeline already exists; remaining work is the list smoke (ADR-005), the documented allowlist, and doc alignment.

### Decision
Close the ticket as gaps-and-docs once ACs are met. Open small follow-up PRs only for missing smokes.

---

## ADR-008: `skipped` does not run in CI

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Decision
CI covers `completed` only. `skipped` is covered locally / by Maestro (KAN-68) and documented.

---

## ADR-009: Default base URL is Development or localhost, never prod

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-003)

### Decision
No Playwright helper or doc defaults to the production URL.
