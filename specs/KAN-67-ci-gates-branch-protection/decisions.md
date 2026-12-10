# KAN-67 — Decision log

ADR-style entries. ADR-001..004 are **Proposed** (engineering) until Gabriel approves `spec.md`. ADR-005, 008, 009 are **PO decisions** (Cadenza, 2026-12-10). ADR-006 and ADR-007 record the PO recommendation on questions that **stay open for Gabriel**.

---

## ADR-001: Vercel preview as admin-portal build gate

**Status:** Proposed — confirmed by PO, see ADR-005

### Context
Jira lists “build del admin-portal”. GHA does not currently run `next build`; Vercel does, and E2E waits for the preview.

### Options
1. Add required `next build` job in GHA.
2. Treat successful preview (wait-for-vercel) as the build gate.

### Decision
Option 2 (proposed); settled by PO in ADR-005.

---

## ADR-002: Enable strict up-to-date on `develop`

**Status:** Proposed — open for Gabriel, see ADR-006

### Decision
Set `required_status_checks.strict = true` so merges require an up-to-date branch with green checks.

---

## ADR-003: Require pull request; checks required; force push off

**Status:** Proposed — approvals count open for Gabriel, see ADR-007

### Decision
Enable “Require a pull request before merging” with the existing status-check contexts. Keep allow_force_pushes disabled.

---

## ADR-004: Flake playbook over removing checks

**Status:** Proposed

### Decision
Document re-run failed jobs; never delete a required check to unblock a merge. Persistent flakes → fix or quarantine the test via PR, not settings bypass.

---

## ADR-005: Vercel preview is the build gate; no `next build` job

**Status:** Accepted — PO (Cadenza), 2026-12-10 (settles ADR-001)

### Context
GHA does not run `next build`; Vercel does, and E2E waits for the preview. A duplicate build costs 2–5 minutes per PR.

### Decision
The build gate is the Vercel preview. No `next build` job is added.

### Consequences
- Positive: no duplicate build minutes.
- Negative: a build failure surfaces through the preview wait job, not a dedicated check.

---

## ADR-006: `strict` (branch up to date) — PO recommends ON; Gabriel decides

**Status:** Open — Gabriel decides. PO recommendation (Cadenza, 2026-12-10): strict ON.

### Context
Matches Jira and prevents merging stale green checks. Cost: more update-branch friction.

### Decision
Not decided. Recommendation: strict ON. Until Gabriel answers, the checklist lists it as ON and AC-4 stays conditional.

---

## ADR-007: Required approvals — PO recommends PR + checks, 0 approvals; Gabriel decides

**Status:** Open — Gabriel decides. PO recommendation (Cadenza, 2026-12-10): PR plus checks only, 0 approvals.

### Context
Solo/small team; approvals would block self-merge without adding a second reviewer.

### Decision
Not decided. Recommendation: require a PR and the checks, 0 approvals.

---

## ADR-008: `enforce_admins` stays `false`

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
Admin bypass is the break-glass path; no break-glass process is defined yet to justify removing it.

### Decision
`enforce_admins` stays `false`. Admins can bypass protection; this is documented in `docs/QA.md`.

### Consequences
- Positive: a break-glass path exists.
- Negative: an admin merge can skip required checks; relies on discipline.

---

## ADR-009: Gabriel applies the settings; the Mac prepares checklist + read-only verification

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Decision
Gabriel does the GitHub clicks. The Mac prepares an exact checklist and a read-only (GET-only) API verification for him, and revalidates the current protection state first. No automation changes GitHub settings.

### Consequences
- Positive: no write-scoped token needed; settings change is a deliberate human action.
- Negative: manual step; the verification must be re-run after Gabriel's changes.
