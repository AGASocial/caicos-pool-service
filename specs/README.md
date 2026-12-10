# Spec-Driven Development (SDD)

This folder holds product/engineering specs for Cadenza work. **Write specs before (or with) code.** Customer-facing detail that must stay private lives in Jira, not here.

## Privacy (public repository)

Specs must **not** contain customer/client data: no customer company names, people names, customer lists, routes, addresses, interview notes, or business figures/counts. Do not read or cite private research dumps. Describe requirements generically (“a pool service company”) and link Jira for details: `https://agasocial.atlassian.net/browse/KAN-xxx`.

## Lifecycle

1. **Spec before code** (`spec.md`) — Análisis UX previo first (user and moment, job story, flow, where it lives in navigation, a text wireframe, empty / loading / error and other states, en/es copy, AC-UX-1…5), then problem, scope / non-goals, requirements, numbered acceptance criteria (`AC-1`…`AC-n`, each testable), data model & API, edge cases. **Gabriel must approve the spec before coding.**
2. **Technical plan + decisions** (`plan.md`, `decisions.md`) — approach; ADR-style log (context, options, decision, consequences).
3. **Tasks** (`tasks.md`) — checklist items linked to the Jira ticket.
4. **Implementation** — ship code with tests that map to each AC; keep an **AC → test** traceability table in `spec.md`.
5. **Close** — fill the **As built** section (what actually shipped, PR link, Jira link). Set status to **Built**.

## Folder convention

```
specs/KAN-xxx-short-name/
  spec.md
  plan.md
  decisions.md
  tasks.md
```

Copy from `specs/_template/` when starting a ticket.

## Status values

| Status | Meaning |
|--------|---------|
| **Draft** | Spec in progress; not ready to build against |
| **PO-reviewed — pending Gabriel's approval for code** | Product Owner answered the open questions; Gabriel still approves `spec.md` (and any question marked open) before code |
| **Approved** | Spec agreed; implementation may start |
| **In progress** | Implementation underway |
| **Built** | Merged / shipped enough to close the ticket (note any pending release) |

## Index

| Ticket | Folder | Title | Status |
|--------|--------|-------|--------|
| [KAN-32](https://agasocial.atlassian.net/browse/KAN-32) | [`KAN-32-photo-archive-r2/`](./KAN-32-photo-archive-r2/) | Photo archive on Cloudflare R2 (off by default) | Built |
| [KAN-64](https://agasocial.atlassian.net/browse/KAN-64) | [`KAN-64-live-status-board/`](./KAN-64-live-status-board/) | Live technician status board (gap-fill on Hoy) | Built |
| [KAN-147](https://agasocial.atlassian.net/browse/KAN-147) | [`KAN-147-free-plan-readonly/`](./KAN-147-free-plan-readonly/) | Free plan expiry → company read-only | Built |
| [KAN-148](https://agasocial.atlassian.net/browse/KAN-148) | [`KAN-148-billing-dunning/`](./KAN-148-billing-dunning/) | Billing dunning & payment-failure grace | Built |
| [KAN-151](https://agasocial.atlassian.net/browse/KAN-151) | [`KAN-151-customer-auto-reports/`](./KAN-151-customer-auto-reports/) | Automatic customer visit report emails | Built |
| [KAN-152](https://agasocial.atlassian.net/browse/KAN-152) | [`KAN-152-report-delivery-log/`](./KAN-152-report-delivery-log/) | Customer report delivery log & unsent view | Built |
| [KAN-165](https://agasocial.atlassian.net/browse/KAN-165) | [`KAN-165-voice-notes/`](./KAN-165-voice-notes/) | Voice notes on jobs, with transcription and classification | Built |
| [KAN-153](https://agasocial.atlassian.net/browse/KAN-153) | [`KAN-153-carry-forward/`](./KAN-153-carry-forward/) | Open-issue carry-forward on the next visit | Built |
| [KAN-154](https://agasocial.atlassian.net/browse/KAN-154) | [`KAN-154-monday-digest/`](./KAN-154-monday-digest/) | Monday digest of open issues | Built |
| [KAN-155](https://agasocial.atlassian.net/browse/KAN-155) | [`KAN-155-shared-properties/`](./KAN-155-shared-properties/) | Shared properties and last-service summary | Built |
| [KAN-156](https://agasocial.atlassian.net/browse/KAN-156) | [`KAN-156-pricing-model/`](./KAN-156-pricing-model/) | Property pricing model (customer price + technician pay) | Built |
| [KAN-158](https://agasocial.atlassian.net/browse/KAN-158) | [`KAN-158-payroll-export/`](./KAN-158-payroll-export/) | Payroll export by technician, date range, and route | Built |
| [KAN-159](https://agasocial.atlassian.net/browse/KAN-159) | [`KAN-159-billing-exceptions/`](./KAN-159-billing-exceptions/) | Billing exceptions audit | Built |
| [KAN-160](https://agasocial.atlassian.net/browse/KAN-160) | [`KAN-160-excel-import/`](./KAN-160-excel-import/) | Excel import of properties and prices | Built |
| [KAN-162](https://agasocial.atlassian.net/browse/KAN-162) | [`KAN-162-mapbox-technician-map/`](./KAN-162-mapbox-technician-map/) | Hoy technician map: Mapbox with automatic MapLibre fallback | Built |
| [KAN-202](https://agasocial.atlassian.net/browse/KAN-202) | [`KAN-202-ops-agent/`](./KAN-202-ops-agent/) | Ops-agent Phase A: read-only operations copilot | Built |
| [KAN-203](https://agasocial.atlassian.net/browse/KAN-203) | [`KAN-203-ai-gateway/`](./KAN-203-ai-gateway/) | Migrate voice-notes AI to Vercel AI Gateway | Built |
| [KAN-212](https://agasocial.atlassian.net/browse/KAN-212) | [`KAN-212-admin-portal-ux/`](./KAN-212-admin-portal-ux/) | Admin portal UX quick fixes and UX tooling | Built |
| [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) | [`KAN-213-navigation/`](./KAN-213-navigation/) | Admin portal navigation and information architecture | Approved |
| [KAN-217](https://agasocial.atlassian.net/browse/KAN-217) | [`KAN-217-ops-agent-mentions/`](./KAN-217-ops-agent-mentions/) | @mentions in Preguntar a Cadenza | Built |
| [KAN-272](https://agasocial.atlassian.net/browse/KAN-272) | [`KAN-272-trial-30-days/`](./KAN-272-trial-30-days/) | 30-day free trial on paid plans (no card, pause at end) | Built |
| [KAN-149](https://agasocial.atlassian.net/browse/KAN-149) | [`KAN-149-stripe-link-e2e/`](./KAN-149-stripe-link-e2e/) | E2E Stripe Link checkout (test mode) | PO-reviewed — pending Gabriel's approval for code |
| [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) | [`KAN-65-playwright-e2e-previews/`](./KAN-65-playwright-e2e-previews/) | Playwright E2E against Vercel previews | PO-reviewed — pending Gabriel's approval for code |
| [KAN-66](https://agasocial.atlassian.net/browse/KAN-66) | [`KAN-66-qa-seed-cleanup/`](./KAN-66-qa-seed-cleanup/) | QA seed/cleanup scoped to QA company | PO-reviewed — pending Gabriel's approval for code |
| [KAN-67](https://agasocial.atlassian.net/browse/KAN-67) | [`KAN-67-ci-gates-branch-protection/`](./KAN-67-ci-gates-branch-protection/) | CI gates and develop branch protection | PO-reviewed — pending Gabriel's approval for code |
| [KAN-68](https://agasocial.atlassian.net/browse/KAN-68) | [`KAN-68-maestro-eas-native/`](./KAN-68-maestro-eas-native/) | Maestro native tests via EAS pre-release | PO-reviewed — pending Gabriel's approval for code |
| [KAN-69](https://agasocial.atlassian.net/browse/KAN-69) | [`KAN-69-vercel-bypass-secret/`](./KAN-69-vercel-bypass-secret/) | Vercel Protection Bypass secret for E2E | PO-reviewed — pending Gabriel's approval for code |
| [KAN-150](https://agasocial.atlassian.net/browse/KAN-150) | [`KAN-150-e2e-video-pr-process/`](./KAN-150-e2e-video-pr-process/) | E2E video / PR media process (rescope) | PO-reviewed — pending Gabriel's approval for code |
