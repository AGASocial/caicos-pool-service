# KAN-157 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-157 |
| **Status** | Approved |

## Approach

A UX quick-fix that renames sidebar items (e.g. Dashboard → Hoy) is expected to land on `develop` first; rebase onto it before any merge. Do not merge until Gabriel approves the Análisis UX previo in the spec.

Add two nullable money columns on `cadenza_service_jobs`, accept them on the existing job create/update APIs and admin forms, strip them from technician payloads, and append them to the existing payroll JSON/CSV. Reuse KAN-156 amount parsing. No new cron, no new email, no mobile UI.

Sequence: migration + rollback → shared amount wiring on job APIs → payroll mapping → admin UI (en/es) → unit tests → local Playwright E2E on Development with qa-billing tenants → PR.

## Components

| Area | Change |
|------|--------|
| DB / migrations | Additive `extra_customer_price` and `extra_technician_pay` on `cadenza_service_jobs` (`NUMERIC(10,2)`, `CHECK (>= 0)`, nullable). No backfill. Rollback drops both columns. No RLS loosening. |
| API / cron | `POST /api/jobs` and `PATCH /api/jobs/[id]`: office-only write, 400 on invalid/negative, 403 if a technician sends the fields, strip from technician GET/list. `GET /api/reports/jobs/payroll`: select the new columns and include them in JSON + CSV. No new cron. |
| Admin UI | Amount inputs on the existing new-job / ad-hoc dispatch form and job detail (next to paid-extras). en/es strings. Payroll export button unchanged (new CSV columns come for free). No new sidebar or menu item; see spec UX analysis. |
| Mobile | No UI. Confirm technician job payloads do not include the new columns. |
| Email / external | None. Do not auto-toggle `has_paid_extras` or `send_paid_extra_report`. |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Flipping `has_paid_extras` when a price is set could email the customer on close | Keep those flags independent. Tests assert they do not change when only amounts are written. |
| Technicians currently may PATCH some job fields | Reject extra amount writes from technician roles with 403; strip columns from their GET/list. |
| Payroll CSV consumers expect a fixed column set | Append new columns at the end; keep existing headers and row identity (one row per completed assigned job). |
| Prod and develop share one DB | Additive nullable columns only; rollback file ready; apply via Supabase MCP, never CI. |
| Property rates mistaken for job extras | Do not copy property prices onto the job. Payroll extras come only from the job columns. |

## Test plan

- Unit: amount parse on job create/update; technician 403 / stripped payloads; payroll row + CSV mapping; flags unchanged when amounts are set; 400 on negative.
- E2E: qa-billing tenants, system Chrome, Development only. Office sets amounts at create and on the job detail; payroll JSON/CSV show them for `scheduled_date`; 401 unauthenticated; technician 403; foreign company isolated; no customer email is sent. Record an MP4 and push it to `e2e-media`.
- Manual / ops: after production deploy, unauthenticated payroll and job POST return 401; `/login` and `/api/billing/plans` stay 200.

## Rollout

1. Apply the additive migration on project `ejhrfnauifgvopshnnuv` via Supabase MCP (shared DB). No CI migration. No production env vars to add.
2. Merge to `develop`, then release to `main`. Confirm Vercel `cadenza.app` production is READY.
3. Smoke: `https://admin.cadenzaops.com/login` 200, `/api/billing/plans` 200, new/changed endpoints 401 without auth.
4. No feature flag needed: columns default to null, UI fields are optional, and no email is introduced.
