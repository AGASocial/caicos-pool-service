# KAN-213 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-213 |
| **Status** | Approved — 29 Nov 2026 (Gabriel, via Cadenza) |

## Approach

UI-only information architecture for the admin portal. No database migration, no new business API, no mobile-app change, no email. This SDD was approved 29 Nov 2026. Sequence is: wait for [KAN-212](https://agasocial.atlassian.net/browse/KAN-212) (renames and layout gap) and [KAN-214](https://agasocial.atlassian.net/browse/KAN-214) (Tabs, Sheet, Command, Skeleton) to merge to `develop`, then change the chrome in a single product-code PR. The Trabajos tab label is Con problemas / With problems, not Incidencias. Catálogo is out of scope (reserved for later with KAN-205).

Layers touched: `Navigation.tsx`, `LayoutWrapper.tsx`, `Navbar.tsx`, settings inner nav / a new `/settings/company` hub, next-intl dictionaries, job and route list query-tab wiring, property-detail tab shell, unit + Playwright coverage.

Feature flags for unshipped items are a small in-repo map (ticket or boolean), not production Vercel env vars.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None. |
| API / cron | None required. Optional: align `billing` entitlement so `operations` cannot open `/billing` if we tighten more than hiding the link. |
| Admin UI | Grouped sidebar (six sections + Configuración pinned at the bottom). Header slot for the ops-agent button and Cmd/Ctrl-K (button rendered only after KAN-202 and its kill switch allow it). Jobs and routes `?tab=` query. Property detail tab shell. Empresa hub at `/settings/company`. Footer dropdown loses Settings and Billing links. Redirect `/routes?tab=map` → list until KAN-210. |
| Mobile (technician app) | None. |
| Email / external | None. |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Collision with KAN-212 on `Navigation.tsx` / `LayoutWrapper.tsx` | KAN-212 merges first (already linked as blocking). Rebase this branch onto that result. Do not start product code before approval. |
| Collision with KAN-214 tabs/command | KAN-214 is also blocking. Use the kit Tabs and Command; do not invent a second tab primitive. |
| Users lose bookmarks | Keep existing paths. Only one redirect (`?tab=map` before the map exists). New paths are unlinked until their feature ships. |
| `/billing` confused with customer invoices | Customer billing uses `/invoices…`. Called out in AC-5 and an open question. |
| Menu grows again | Hidden-until-shipped rule; later tickets must justify any item not already reserved here. |
| Flash of the office menu for a technician | Skeleton the nav until role is known. |
| Public repo | No customer or Caicos data in fixtures or screenshots. |

## Test plan

- Unit: nav tree for owner, admin, operations, technician; hidden placeholders; billing link hidden for operations and technicians; agent button absent from the sidebar and for technicians; `?tab=` round-trip for jobs and routes; map-tab redirect.
- E2E: Playwright against Development, QA/qa-billing tenants only, system Chrome. Office walkthrough of Hoy → Incidencias → Trabajos tabs (Todos, Con problemas, Por técnico) → Propiedades. Technician cannot see Plan, Reportes, Equipo, Incidencias, or the agent button. Screenshots at 375 and 1280 px. MP4 on e2e-media, embedded in the PR.
- Manual / ops: Vercel READY; smoke `/login` 200 and `/api/billing/plans` 200. No production env vars changed.

## Rollout

1. KAN-212 merged (quick fixes + skills + template).
2. KAN-214 merged (kit).
3. This SDD approved by Gabriel (29 Nov 2026). The approved folder lives in `specs/KAN-213-navigation/` (docs-only PR).
4. After KAN-212 and KAN-214 have merged, implement on a branch from `develop`, PR to `develop`, then release to `main`. No migration. No Vercel production env changes.
5. Later feature tickets un-hide their reserved items (KAN-158, 159, 160, 202, 205–211). KAN-215 can land in parallel and is not a hard blocker.
6. KAN-157 stays unblocked by this IA.

No cron, no kill switch, no Gabriel-owned production secrets.
