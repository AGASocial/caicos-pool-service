# KAN-214 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-214 |
| **Status** | Draft — awaiting Gabriel's approval before coding |

## Approach

UI-only component kit for the admin portal. No database migration, no new business API, no mobile-app change, no email, no new menu item. Add shadcn primitives (new-york, slate) plus thin Cadenza wrappers (DataTable cards at 375 px, EmptyState, nav/list Skeleton helpers, Command shortcut). The Sheet must be a drop-in for the module KAN-202 already imports from `@/components/ui/sheet`.

Sequence: this SDD approved by Gabriel; then implement on a branch from `develop` (already contains KAN-212). After the kit merges, KAN-213 product code starts and consumes Tabs, Command, and the nav Skeleton. KAN-202 rebases onto the canonical Sheet rather than keeping a fork.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None. If a migration appears necessary, stop and re-approve before touching the shared database. |
| API / cron | None. |
| Admin UI | `sheet`, `tabs`, `command`, `skeleton`, `empty-state`, `data-table` (and `table` primitives if split). en/es fallback keys. Unit tests. Optional first list adoption if Gabriel approves question 1. |
| Mobile (technician app) | None. |
| Email / external | None. |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Incompatible Sheet vs KAN-202 | Same path and API (`side`, `showCloseButton`, `showOverlay`, `modal`, className, Escape). Compare with the KAN-202 module when implementing. |
| Accidental second tab or panel primitive | This kit is the only Tabs and Sheet. Later tickets must import it. |
| Scope creep (migrate every list) | Out of scope. At most one list if question 1 is yes. |
| Command becomes a second menu | Default is shortcut + agent action only (question 2). |
| Double navigation chrome | Do not add a kitchen-sink route or a header button in this ticket. |
| Public repo | No customer or Caicos data in fixtures or screenshots. |
| Collision with KAN-213 / KAN-202 branches | Docs now; product code after approval, from current `develop`. Those tickets rebase onto the kit. |

## Test plan

- Unit: Sheet open/Escape/close; DataTable table vs cards and empty/loading slots; EmptyState action name; Tabs keyboard / aria; Command shortcut; no new nav item.
- E2E (product-code PR only): Playwright against Development, QA/qa-billing tenants only. Fixture at 375 and 1280 px. MP4 on e2e-media, embedded in that PR.
- Manual / ops (when the product-code PR ships): Vercel READY; smoke `/login` 200 and `/api/billing/plans` 200. No production env vars changed.

## Rollout

1. This SDD approved by Gabriel.
2. Implement on a branch from `develop`, PR to `develop`, then release to `main`. No migration. No Vercel production env changes.
3. KAN-213 product code follows, using Tabs, Command, and Skeleton. KAN-202 / KAN-215 / KAN-216 use the same Sheet.

No cron, no kill switch, no Gabriel-owned production secrets.
