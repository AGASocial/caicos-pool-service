# KAN-212 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-212 |
| **Status** | Approved |

## Approach

UI-only and docs/tooling work in `admin-portal` plus `specs/` and `.cursor/skills/`. No migrations, no cron, no emails, no mobile app changes. Sequence: SDD (this folder) → i18n + navigation/layout/dashboard/AlertDialog/PageHeader → skills and template → lint/tsc/unit → web-design-guidelines review of changed UI → Playwright + screenshots + e2e-media video → PR develop, then main, then production smoke.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| API / cron | None |
| Admin UI | i18n, Navigation section headers, LayoutWrapper padding and plan link, DashboardClient links/padding/PageHeader, AlertDialog on four confirms, PageHeader on dashboard pages |
| Mobile | None (technician-app out of scope) |
| Email / external | None |
| Tooling | `.cursor/skills/web-design-guidelines/`, `.cursor/skills/cadenza-ux/SKILL.md`, `specs/_template/spec.md` |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Over-renaming invoice or "problem on a visit" copy | Limit changes to the listed concepts; review diffs of `messages/*.json` |
| PageHeader sweep misses a page or double-renders titles | Grep for leftover `text-2xl sm:text-3xl font-bold tracking-tight` header blocks under `(dashboard)` |
| shadcn AlertDialog missing | Add it with the project's `components.json` (new-york, slate) |
| Tests assert old English/Spanish strings | Update those tests in the same change |
| Collision with KAN-157 / other Mac worktrees | Work only in `~/wt/kan-212-ux-quick-fixes` |

## Test plan

- Unit: jest in `admin-portal`; update broken string assertions.
- E2E: new focused Playwright spec on Development with QA tenants only (`qa-billing-*` / existing helpers). Cover nav labels, section headers, issues "View all", clickable cards, plan link for owner on mobile width, and one AlertDialog cancel. Screenshots at 375 and 1280. Record MP4 when `RECORD_VIDEO=1`.
- Manual / ops: after production deploy, `GET /login` 200 and `GET /api/billing/plans` 200. Do not change Vercel production env vars.

## Rollout

No feature flag. Merge to develop, then main. KAN-157 rebases after this lands. No production env var changes.
