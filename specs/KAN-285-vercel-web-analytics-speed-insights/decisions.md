# KAN-285 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-285

---

## ADR-001: Instrument both cadenza.app and cadenza.web; landing lives in this repo

**Status:** Proposed

### Context

Ticket names admin (`cadenza.app` / admin.cadenzaops.com) and marketing (`cadenza.web`). Need a single source of truth for landing HTML.

### Decision

Landing is **`landing-page/` in this monorepo** (static EN/ES `index.html`), deployed as Vercel project `cadenza.web`. Admin is `admin-portal/` → `cadenza.app`. No separate marketing repo required for this ticket.

### Consequences

- Specs and implementation stay in one git branch.
- Existing Web Analytics script on landing must be preserved when adding Speed Insights.

---

## ADR-002: Stay on Pro base Web Analytics + free Speed Insights (no Plus)

**Status:** Proposed

### Context

Team **agasocial** is on **Pro** (CLI confirmed 2026-12-14). Plus add-ons add monthly fees and, for Speed Insights Plus, paid event usage with no included allowance on Pro.

### Decision

**Do not** enable Web Analytics Plus or Speed Insights Plus in v1. Accept Pro Web Analytics **pay-per-event** ($0.03 / 1K) against team credit, and free Speed Insights **10k events / rolling 30 days** (pause on limit, site stays up).

### Consequences

- Positive: predictable product fees; free RES for vitals.
- Negative: Web Analytics has no free event bucket on Pro per docs table — monitor Usage early.
- Docs: [Web Analytics limits](https://vercel.com/docs/analytics/limits-and-pricing) (updated 2026-08-25); [Speed Insights limits](https://vercel.com/docs/speed-insights/limits-and-pricing) (updated 2026-09-23).

---

## ADR-003: beforeSend redaction on admin; production-oriented collection

**Status:** Proposed

### Context

Admin URLs may include invite codes, auth tokens, or UUID resource ids. Vercel docs recommend configuring Analytics so sensitive data is not collected ([Privacy](https://vercel.com/docs/analytics/privacy-policy), `beforeSend` in [package docs](https://vercel.com/docs/analytics/package)).

### Decision

Implement a shared redact helper + `beforeSend` on `<Analytics />` (and Speed Insights when supported). Prefer production-only mode. No Cadenza UI for analytics.

### Consequences

- Slight under-counting of auth routes is acceptable.
- Unit tests lock the deny-list.

---

## ADR-004: No Cadenza navigation entry

**Status:** Proposed

### Context

Project rule: do not add admin-portal menu items pending Cadenza navigation proposal.

### Decision

Analytics remain in the **Vercel dashboard** only. Do not touch `Navigation.tsx` or Settings nav.

### Consequences

- Zero product-nav risk; reviewers use Vercel access.
