# KAN-66 — Decision log

ADR-style entries. ADR-001..005 are **Proposed** (engineering) until Gabriel approves `spec.md`; ADR-006..010 are **PO decisions** (Cadenza, 2026-12-10) that settle the open questions.

---

## ADR-001: No migration; script-only on shared DB

**Status:** Proposed

### Context
Prod and develop share one Supabase DB. Jira forbids migrations for this work.

### Decision
Harden TypeScript seed/cleanup only. No SQL migrations, no RLS changes.

### Consequences
- Positive: zero schema risk.
- Negative: safety is application-level discipline + tests.

---

## ADR-002: Central QA scope helper + abort

**Status:** Proposed

### Options
1. Rely on carefully written `.eq('company_id', QA_COMPANY_ID)` at each call site.
2. Mandatory helper that throws unless id === QA constant.

### Decision
Option 2 (proposed).

---

## ADR-003: Delete storage objects linked to QA photo rows only

**Status:** Proposed — refined by PO, see ADR-007

### Decision
On cleanup, for each QA `cadenza_report_photos` row, remove the storage object then the row. Never `list`+delete the entire `report-photos` bucket.

---

## ADR-004: Never delete QA company or primary QA users

**Status:** Proposed

### Decision
Cleanup may remove qa-tech2/3 only when profile is QA-scoped. qa-admin, qa-tech, and the company row are permanent fixtures.

---

## ADR-005: Local confirm flag on shared DB

**Status:** Proposed — confirmed by PO, see ADR-009

### Decision
Require `--confirm-shared-db` when `CI` is unset; CI runs without the flag.

---

## ADR-006: Guard = static/unit test on `assertQaCompanyId` / `scopedToQa`; no live canary

**Status:** Accepted — PO (Cadenza), 2026-12-10 (settles ADR-002 verification)

### Context
A live canary count on the shared DB is noisy and touches data outside the QA company.

### Options
1. Live canary count against Development.
2. Static or unit test that every mutation goes through the QA scope helpers.

### Decision
Option 2. No live canary.

### Consequences
- Positive: deterministic, runs in the unit-test job, touches no other company.
- Negative: proves code discipline, not runtime DB state.

---

## ADR-007: Storage cleanup only from QA `cadenza_report_photos` rows; paths logged; dry-run in the PR

**Status:** Accepted — PO (Cadenza), 2026-12-10 (refines ADR-003)

### Decision
Storage cleanup runs only on paths taken from QA rows of `cadenza_report_photos`, logging the paths before deleting. The PR must show a dry-run listing those paths before the real delete. Never delete the whole bucket.

### Consequences
- Positive: a human sees the exact paths before anything is removed.
- Negative: needs a `--dry-run` mode and one extra review step in the PR.

---

## ADR-008: Keep deleting the qa-admin subscription on cleanup

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
Seed recreates the Pro subscription, so plan gating stays deterministic.

### Decision
Keep it. The PR confirms that seed recreates Pro.

---

## ADR-009: `--confirm-shared-db` required locally when `CI` is unset

**Status:** Accepted — PO (Cadenza), 2026-12-10 (confirms ADR-005)

### Decision
Yes. CI runs with `CI=true` and needs no flag.

---

## ADR-010: Parallel-run contention accepted; no lock/lease table

**Status:** Accepted — PO (Cadenza), 2026-12-10

### Context
Two PRs can run E2E against the one QA company at the same time. A lock or lease table would require a migration, which this ticket forbids.

### Decision
Accepted for now. No lock or lease table.

### Consequences
- Positive: no migration, no new moving part.
- Negative: rare cross-PR collisions possible; revisit only if they bite.
