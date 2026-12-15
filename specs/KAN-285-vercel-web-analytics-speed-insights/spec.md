# KAN-285 — Vercel Speed Insights (free tier only)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-285 |
| **Epic** | _(ops / observability — link when known)_ |
| **Status** | Draft — specs only; Gabriel approves before code |
| **PR** | _(none yet — docs branch only)_ |
| **Rescope** | 2026-12-15 — Speed Insights only (ADR-005); Web Analytics out of scope |

> Privacy: no customer data. Do not log real URLs that contain tokens or PII in this file.
> No secrets. This branch adds **no app code**, does **not** change Vercel dashboard settings, and does **not** deploy.

## What exists today (inventory)

| Piece | Today | Gap / action |
|-------|-------|--------------|
| **Admin app project** | Vercel project `cadenza.app` → `https://admin.cadenzaops.com` (`admin-portal/`) | **No** `@vercel/analytics` and **no** `@vercel/speed-insights` in `admin-portal/package.json`. **No** `<Analytics />` / `<SpeedInsights />` in layouts. Add **Speed Insights only**. |
| **Root layout** | `admin-portal/src/app/[locale]/layout.tsx` — fonts, providers; no vitals component | Mount `<SpeedInsights />` only |
| **Marketing landing** | Static HTML under `landing-page/` → Vercel `cadenza.web` → `https://www.cadenzaops.com` | **Web Analytics script present** (`/_vercel/insights/script.js`) on EN+ES index **and** privacy/terms/support HTML — **remove** (billable on Pro). **Speed Insights script missing** — add on EN+ES **index only**. |
| **Admin Web Analytics** | Confirmed absent: no `@vercel/analytics`, no `<Analytics />`, no insights script in admin-portal | Do **not** add Web Analytics |
| **Team plan** | Vercel team **agasocial**, plan **pro** (CLI 2026-12-14) | Stay on **free** Speed Insights |

## Problem

Cadenza lacks first-party Core Web Vitals / Real Experience Score in production. Web Analytics on Pro bills from the first event ($0.03 / 1K + overage) and is **out of scope**. Free Speed Insights (10k events / rolling 30 days, collection pauses past the limit) is the only observability product in this ticket.

## Scope

### In scope

- **cadenza.app (admin):** add `@vercel/speed-insights` and mount `<SpeedInsights />` in `admin-portal/src/app/[locale]/layout.tsx`; optional `beforeSend` / route redact where the package supports it; production-oriented collection; optional `sampleRate`.
- **cadenza.web (landing):** add `/_vercel/speed-insights/script.js` on EN + ES **index** pages only.
- **Remove** existing Web Analytics scripts (`/_vercel/insights/script.js`) from all `landing-page/**/*.html` that include them (index, privacy, terms, support, EN+ES) so the landing does not generate billable Web Analytics events.
- Document free Speed Insights limits (dated official docs) and how to stay within them.
- Manual task for Gabriel: enable **Speed Insights only** in the Vercel dashboard for `cadenza.app` and `cadenza.web`. Do not enable Web Analytics.

### Non-goals

- **Vercel Web Analytics** (package, `<Analytics />`, insights scripts, dashboard enablement) — out of scope per ADR-005.
- Enabling Speed Insights (or any Vercel product) in the Vercel UI from this branch / agent session — **Gabriel only**.
- Never touch Vercel or production environment variables from agents.
- Web Analytics Plus or Speed Insights Plus add-ons.
- Custom event tracking / marketing funnels.
- Changing Spend Management (optional Gabriel recommendation only).
- Mobile (Expo) analytics.
- New Cadenza admin menu items.

## Análisis UX previo

Observability injection is invisible in Cadenza UI; UX still documents placement and failure modes.

### Usuario y momento

- **End users** of admin.cadenzaops.com and www.cadenzaops.com — no new UI chrome.
- **Gabriel / PO** — view aggregated Speed Insights (RES / vitals) in the Vercel dashboard after enablement.

### Job story

When we run Cadenza in production, we want anonymous Core Web Vitals / RES in Vercel on the free Speed Insights tier so we can catch performance regressions without paying for Web Analytics or Plus add-ons.

### Flujo (AC-UX-1)

1. Visitor loads admin or landing **index** in **production**.
2. Speed Insights component/script sends anonymized vitals to Vercel.
3. Admin may redact sensitive path/query via `beforeSend` when supported.
4. Gabriel opens Vercel → project → **Speed Insights** (not Web Analytics).

### Dónde vive en la navegación (AC-UX-2)

- **Not in the Cadenza admin sidebar.** Data lives in the **Vercel dashboard** only.
- Do **not** add anything to `Navigation.tsx` or Settings nav.
- Placement in product code: root locale layout (admin) and static `<script>` on landing index pages.

### Text wireframe (AC-UX-3)

Admin (conceptual — no visible chrome):

```
<html>
  <body>
    … existing providers …
    {children}
    <SpeedInsights sampleRate={…?} beforeSend={…?} />
  </body>
</html>
```

Landing EN/ES index (end of `<body>`):

```
  <!-- Web Analytics insights script MUST NOT be present -->
  <script defer src="/_vercel/speed-insights/script.js"></script>
</body>
```

### Empty / loading / error (AC-UX-4, AC-UX-5)

| State | What happens |
|-------|----------------|
| **Dashboard not enabled** | Scripts/components may no-op until Gabriel enables Speed Insights per project — sites keep working. |
| **Preview / local** | Prefer production-only collection so preview traffic does not burn the free 10k/30d pool. |
| **beforeSend returns null** | Event dropped; page still works. |
| **Quota (Speed Insights free)** | Collection **pauses** while rolling usage stays high; **sites keep running**; **no bill**. |
| **User-visible empty/error** | None in Cadenza UI — failures are silent by design. |

### UX acceptance criteria

- [ ] **AC-UX-1:** Silent production collection of Speed Insights only; no Cadenza-facing analytics UI.
- [ ] **AC-UX-2:** No new Cadenza nav / Settings item; Vercel dashboard only.
- [ ] **AC-UX-3:** Wireframe matches layout + landing script placement (Speed Insights only; no insights script).
- [ ] **AC-UX-4:** Documented states: dashboard off, preview/local, redact drop, free-tier pause — sites stay up.
- [ ] **AC-UX-5:** No user-visible empty/error chrome in Cadenza for vitals failures.

## Requirements

1. Install `@vercel/speed-insights` in `admin-portal`; render `<SpeedInsights />` from `@vercel/speed-insights/next` in `admin-portal/src/app/[locale]/layout.tsx`. Do **not** install or mount `@vercel/analytics` / `<Analytics />`.
2. Admin: prefer production-only collection; optional `sampleRate`; `beforeSend` redact sensitive query keys / UUID path segments when the Speed Insights package supports it ([Speed Insights package](https://vercel.com/docs/speed-insights/package)).
3. Landing: add `/_vercel/speed-insights/script.js` to `landing-page/index.html` and `landing-page/es/index.html` only.
4. **Remove** `/_vercel/insights/script.js` from every landing HTML file that currently loads it (EN+ES index, privacy, terms, support) so Web Analytics does not fire billable events.
5. Cost control: free Speed Insights only; no Plus; no Web Analytics.
6. Manual enablement checklist for Gabriel (**Speed Insights only**, both projects) in `tasks.md`. Agents never touch Vercel dashboard or production env vars.

## Acceptance criteria

- [ ] **AC-UX-1..5:** No Cadenza nav item; silent collection; production preference; documented free-tier pause (no bill).
- [ ] **AC-1:** Admin root locale layout includes `<SpeedInsights />` after `@vercel/speed-insights` is added; **no** `<Analytics />` / `@vercel/analytics`.
- [ ] **AC-2:** Admin redact / `beforeSend` (when supported) unit-tested for sensitive query/ids; otherwise documented as N/A for the installed package version.
- [ ] **AC-3:** `landing-page/index.html` and `landing-page/es/index.html` include `/_vercel/speed-insights/script.js` and do **not** include `/_vercel/insights/script.js`.
- [ ] **AC-4:** All landing HTML that previously loaded `/_vercel/insights/script.js` no longer includes that script (index, privacy, terms, support, EN+ES as applicable).
- [ ] **AC-5:** Spec documents free Speed Insights quotas, pause-on-limit behavior, and stay-within-limits recommendations with **dated** official doc citations; Web Analytics called out as out of scope / billable on Pro.
- [ ] **AC-6:** `tasks.md` includes Gabriel's manual **Speed Insights** enablement for `cadenza.app` and `cadenza.web` (not Web Analytics).
- [ ] **AC-7:** Implementation does not flip Vercel project settings or production env vars from CI/agent; no secrets printed.

## Plan / limits / cost (summary)

**Team plan (confirmed 2026-12-14):** Vercel team **agasocial**, plan **Pro**. Projects: `cadenza.app`, `cadenza.web`.

### Web Analytics — out of scope (billable on Pro)

Source: [Pricing for Web Analytics](https://vercel.com/docs/analytics/limits-and-pricing) — **Last updated August 25, 2026**.

| Item | Pro |
|------|-----|
| Included events / month | **None** on base Pro (Hobby has 50k) |
| Overage | **$0.03 per 1K events** |
| On limit | Continues and is **billed** (does not pause) |

Do **not** enable Web Analytics or ship `@vercel/analytics` / insights scripts. Existing landing insights scripts must be **removed** (AC-4).

### Speed Insights — in scope (free tier)

Source: [Limits and Pricing for Speed Insights](https://vercel.com/docs/speed-insights/limits-and-pricing) — **Last updated September 23, 2026**.

| Item | Free Speed Insights (this ticket) | Speed Insights Plus |
|------|-----------------------------------|---------------------|
| Price | Free on all plans | $10 / project / month on Pro + event usage |
| Included | **10,000 events over the last 30 days**, shared across the team | None included on Pro |
| Overage | N/A on free tier — **does not bill** | $0.65 per 10,000 Plus events on Pro |
| On limit (free) | Collection **pauses** ≥14 days while rolling usage stays high; **sites keep running** | Continues with billing |
| Metrics | Real Experience Score (RES) | Full CWV, richer breakdowns |

### Recommendations to stay within limits

1. **Production only** — avoid preview/dev burning the shared 10k/30d pool.
2. **Do not buy Speed Insights Plus** until free RES is insufficient.
3. **`sampleRate`** (e.g. `0.5`) if approaching 10k/30d across admin + landing — [sampleRate docs](https://vercel.com/docs/speed-insights/package).
4. **Index-only** Speed Insights on landing; no scripts on privacy/terms/support.
5. **Two projects share** the free Speed Insights pool — monitor team Usage → Observability.
6. Optional: Gabriel sets Spend Management alerts (not automated here).

## Open questions

| # | Question | Recommendation |
|---|----------|----------------|
| OQ-1 | Enable Web Analytics (base or Plus)? | **No** — out of scope (ADR-005). Pro bills from the first event; remove existing insights scripts. |
| OQ-2 | Enable Speed Insights Plus ($10/project)? | **No** for v1 — stay on free 10k/30d RES; add `sampleRate` if nearing limit. |
| OQ-3 | Speed Insights on privacy/terms/support HTML too? | **No** — EN+ES index only to save free events. Still **remove** Web Analytics scripts from those pages. |
| OQ-4 | Initial Speed Insights `sampleRate`? | Start at **1.0** (default); lower if Usage approaches free cap. |
| OQ-5 | If Web Analytics was already enabled in the Vercel dashboard for `cadenza.web`? | **Leave disabled / do not enable**; after removing scripts, confirm Usage shows no Web Analytics events. Gabriel-only dashboard check. |
| OQ-6 | Redact admin routes for Speed Insights? | **Yes** when `beforeSend` is supported — same deny-list as prior Analytics plan (tokens, codes, UUID path segments). |

## As built

_(fill after implementation)_
