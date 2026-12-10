# KAN-69 — Decision log

ADR-style entries. ADR-001..003 are **Proposed** (engineering) until Gabriel approves `spec.md`; ADR-004..008 are **PO decisions** (Cadenza, 2026-12-10).

---

## ADR-001: Single GitHub secret name

**Status:** Proposed

### Decision
Use only `VERCEL_AUTOMATION_BYPASS_SECRET` in Actions and docs. Do not introduce aliases without migrating references.

---

## ADR-002: Gabriel-only value handling

**Status:** Proposed — confirmed by PO, see ADR-008

### Decision
Secret values are created/rotated by Gabriel in Vercel + GitHub. Specs and agents reference **names** only.

---

## ADR-003: Docs-first close if wiring already works

**Status:** Proposed — confirmed by PO, see ADR-007

### Context
Playwright, workflow, and GitHub secret name already exist.

### Decision
Treat remaining work as verify + rotation runbook unless AC-1 fails.

---

## ADR-004: Verify the Vercel-side bypass only; no rotation

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Decision
Gabriel confirms in the Vercel UI that the bypass is still valid. Verify only, no rotation.

### Consequences
- Positive: no E2E outage risk from a desync.
- Negative: provenance/age of the existing secret is not renewed.

---

## ADR-005: No scheduled rotation; rotate only on a suspected leak, in a fixed order

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
Rotating Vercel without updating GitHub breaks all PR E2E until fixed.

### Decision
No scheduled rotation. On a suspected leak only: (1) Vercel, (2) GitHub, (3) re-run E2E.

### Consequences
- Positive: rotation happens only when needed, with a known-safe order.
- Negative: a never-leaked secret can stay unchanged for a long time.

---

## ADR-006: One bypass for previews and QA; don’t touch prod

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Decision
One automation bypass serves previews and QA. Production protection and env are not touched.

---

## ADR-007: Close KAN-69 as docs + verification

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-003)

### Decision
Wiring already exists; the ticket closes after Gabriel’s Vercel-UI confirmation and the leak-response docs land.

---

## ADR-008: Only Gabriel sees the value; it is never printed

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-002)

### Decision
Only Gabriel sees the secret value. Agents and CI use GitHub Secrets injection and never print it (specs, logs, artifacts, PR bodies, Jira, chat).
