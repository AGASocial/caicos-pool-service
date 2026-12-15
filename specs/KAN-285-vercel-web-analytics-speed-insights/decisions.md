# KAN-285 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-285

---

## ADR-001: Instrument both cadenza.app and cadenza.web; landing lives in this repo

**Status:** Accepted

### Context

Ticket names admin (`cadenza.app` / admin.cadenzaops.com) and marketing (`cadenza.web`). Need a single source of truth for landing HTML.

### Decision

Landing is **`landing-page/` in this monorepo** (static EN/ES `index.html`), deployed as Vercel project `cadenza.web`. Admin is `admin-portal/` → `cadenza.app`. No separate marketing repo required for this ticket.

### Consequences

- Specs and implementation stay in one git branch.
- Landing HTML changes (remove Web Analytics scripts; add Speed Insights on index) land in this repo.

---

## ADR-002: Stay on free Speed Insights (no Plus) — superseded in part by ADR-005

**Status:** Superseded (Web Analytics portion) / still valid for Speed Insights Plus = no

### Context

Team **agasocial** is on **Pro** (CLI confirmed 2026-12-14). Plus add-ons add monthly fees.

### Original decision (2026-12-14)

Stay on Pro base Web Analytics + free Speed Insights; do not enable Plus add-ons.

### Update (2026-12-15)

Web Analytics is **out of scope** entirely (see ADR-005). Remaining: **do not** enable Speed Insights Plus; use free 10k/30d only.

### Consequences

- Free RES for vitals; collection pauses at limit with no overage charge.
- Docs: [Speed Insights limits](https://vercel.com/docs/speed-insights/limits-and-pricing) (updated 2026-09-23).

---

## ADR-003: beforeSend redaction on admin; production-oriented collection

**Status:** Accepted (Speed Insights only)

### Context

Admin URLs may include invite codes, auth tokens, or UUID resource ids. Prefer not to send those paths/queries with vitals payloads.

### Decision

When `@vercel/speed-insights` supports `beforeSend`, implement a shared redact helper. Prefer production-only mode. No Cadenza UI for observability. **No** Web Analytics `beforeSend` (product out of scope).

### Consequences

- Slight under-counting of auth routes is acceptable.
- Unit tests lock the deny-list when helper is implemented.

---

## ADR-004: No Cadenza navigation entry

**Status:** Accepted

### Context

Project rule: do not add admin-portal menu items pending Cadenza navigation proposal.

### Decision

Speed Insights remain in the **Vercel dashboard** only. Do not touch `Navigation.tsx` or Settings nav.

### Consequences

- Zero product-nav risk; reviewers use Vercel access.

---

## ADR-005: Speed Insights only — Web Analytics out of scope (free stats for now)

**Status:** Accepted  
**Date:** 2026-12-15  
**Decider:** Gabriel

### Context

KAN-285 originally scoped both Vercel Web Analytics and Speed Insights. On Pro, Web Analytics has **no included event bucket** and bills **$0.03 per 1K events** (plus overage), from the first collected event. Free Speed Insights includes **10,000 events over a rolling 30 days**, shared across the team; past the limit, collection **pauses** and **does not bill**.

Gabriel (2026-12-15): *"con respecto a stats solo manten las cosa gratis por ahora"* — keep only the free stats products for now.

Landing already ships `/_vercel/insights/script.js` on multiple HTML pages, which would generate billable Web Analytics events if that product is enabled. Admin-portal does **not** load `@vercel/analytics` / `<Analytics />`.

### Options considered

1. Keep both Web Analytics + free Speed Insights (prior draft).
2. **Speed Insights free tier only;** remove / never add Web Analytics. ← chosen
3. Enable Web Analytics Plus / Speed Insights Plus.

### Decision

**Scope = free Vercel Speed Insights only** for `cadenza.app` and `cadenza.web`.

- **In:** `@vercel/speed-insights` / `<SpeedInsights />` (admin); `/_vercel/speed-insights/script.js` on landing EN+ES index; Gabriel enables Speed Insights in the Vercel dashboard.
- **Out:** `@vercel/analytics`, `<Analytics />`, `/_vercel/insights/script.js`, enabling Web Analytics in the dashboard, Plus add-ons.
- **Cleanup:** remove existing landing Web Analytics scripts so they cannot generate billable events.
- Agents never change Vercel dashboard settings or production env vars.

### Consequences

- Positive: $0 product fee for vitals; pause-not-bill at free limit; aligns with “solo gratis.”
- Negative: no first-party pageview / visitor analytics in Vercel until a future ticket revisits Web Analytics or another free tool.
- Implementation must delete insights scripts (AC-4) and must not add Analytics packages (AC-1).
