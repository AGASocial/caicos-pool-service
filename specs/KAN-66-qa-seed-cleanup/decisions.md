# KAN-66 — Decision log

ADR-style entries. All **Proposed** until Gabriel approves `spec.md`.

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

**Status:** Proposed

### Decision
On cleanup, for each QA `cadenza_report_photos` row, remove the storage object then the row. Never `list`+delete the entire `report-photos` bucket.

---

## ADR-004: Never delete QA company or primary QA users

**Status:** Proposed

### Decision
Cleanup may remove qa-tech2/3 only when profile is QA-scoped. qa-admin, qa-tech, and the company row are permanent fixtures.

---

## ADR-005: Local confirm flag on shared DB

**Status:** Proposed

### Decision
Require `--confirm-shared-db` when `CI` is unset; CI runs without the flag.
