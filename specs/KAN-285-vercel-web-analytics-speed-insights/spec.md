# KAN-285 — Vercel Web Analytics + Speed Insights

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-285 |
| **Epic** | _(ops / observability — link when known)_ |
| **Status** | Draft — specs only; Gabriel approves before code |
| **PR** | _(none yet — docs branch only)_ |

> Privacy: no customer data. Do not log real URLs that contain tokens or PII in this file.
> No secrets. This branch adds **no app code**, does **not** change Vercel dashboard settings, and does **not** deploy.

## What exists today (inventory)

| Piece | Today | Gap |
|-------|-------|-----|
| **Admin app project** | Vercel project `cadenza.app` → production URL `https://admin.cadenzaops.com` (Next.js in `admin-portal/`) | No `@vercel/analytics` / `@vercel/speed-insights` in `admin-portal/package.json` |
| **Root layout** | `admin-portal/src/app/[locale]/layout.tsx` — fonts, `QueryProvider`, `ThemeRegistry`, `NextIntlClientProvider`; **no** `<Analytics />` / `<SpeedInsights />` | Add both in root layout |
| **Marketing landing** | **This repo:** static HTML under `landing-page/` (EN `landing-page/index.html`, ES `landing-page/es/index.html`). Vercel project `cadenza.web` → `https://www.cadenzaops.com` | Web Analytics script **already present** (`/_vercel/insights/script.js` at end of EN + ES index). **Speed Insights script missing** |
| **Other HTML** | `landing-page/privacy.html`, `terms.html`, `support.html` (+ ES privacy/terms) | Out of primary scope unless Gabriel wants scripts on legal pages too (recommend: marketing index pages only) |
| **Team plan** | Vercel CLI (`vercel whoami` → `byagasocial`; `vercel teams ls` → team **agasocial**, plan **pro**) | Cost/limits must follow Pro pricing |

## Problem

Cadenza has little first-party visibility into production traffic and Core Web Vitals. Admin portal has no Analytics/Speed Insights packages. Landing already loads Web Analytics but not Speed Insights, and dashboard enablement is a manual Gabriel step.

## Scope

### In scope

- **cadenza.app (admin):** add `@vercel/analytics` (`Analytics`) and `@vercel/speed-insights` (`SpeedInsights`) to the root locale layout; consider `beforeSend` to strip sensitive query params / IDs from URLs.
- **cadenza.web (landing):** ensure Web Analytics script remains; add Speed Insights script (`/_vercel/speed-insights/script.js`) on EN and ES **index** pages.
- Document Pro plan limits/cost (official docs, dated) and how to stay within them.
- Manual task for Gabriel: enable Web Analytics and Speed Insights in the Vercel dashboard for **both** projects.

### Non-goals

- Enabling Analytics/Speed Insights in the Vercel UI from this branch / agent session.
- Web Analytics Plus or Speed Insights Plus add-ons (recommend stay on included/free tiers first).
- Custom event tracking / marketing funnels in this ticket.
- Changing Spend Management settings (recommend Gabriel configure alerts separately).
- Mobile (Expo) analytics.

## Análisis UX previo

Observability injection is mostly invisible; UX still documents placement and failure modes.

### Usuario y momento

- **End users** of admin.cadenzaops.com and www.cadenzaops.com — no new UI chrome.
- **Gabriel / PO** — view aggregated Analytics and Speed Insights in the Vercel dashboard after enablement.

### Job story

When we run Cadenza in production, we want anonymous page-view and performance signals in Vercel so we can catch regressions and traffic spikes without adding a third-party analytics vendor.

### Flujo (AC-UX-1)

1. Visitor loads admin or landing in **production**.
2. Script/component sends anonymized pageview / vitals to Vercel (no cookies per Vercel Web Analytics privacy docs).
3. Sensitive query params / dynamic IDs are redacted client-side via `beforeSend` (admin) where configured.
4. Gabriel opens Vercel → project → Analytics / Speed Insights.

### Dónde vive en la navegación (AC-UX-2)

- **Not in the Cadenza admin sidebar.** Data lives in the **Vercel dashboard**, not a Cadenza menu item.
- Do **not** add anything to `Navigation.tsx` or Settings nav.
- Placement in product code: root layout (admin) and static `<script>` tags (landing). Pending Cadenza nav proposal is irrelevant here.

### Text wireframe (AC-UX-3)

Admin (conceptual — no visible chrome):

```
<html>
  <body>
    … existing providers …
    {children}
    <Analytics beforeSend={…} />
    <SpeedInsights sampleRate={…?} />
  </body>
</html>
```

Landing EN/ES (end of `<body>`):

```
  <script defer src="/_vercel/insights/script.js"></script>
  <script defer src="/_vercel/speed-insights/script.js"></script>
</body>
```

### Empty / loading / error (AC-UX-4, AC-UX-5)

| State | What happens |
|-------|----------------|
| **Dashboard not enabled** | Scripts may no-op / not collect until Gabriel enables per project — sites keep working. |
| **Preview / local** | Prefer production-only collection (`mode="production"` or framework auto) so preview traffic does not burn quota. |
| **beforeSend returns null** | Event dropped; page still works. |
| **Quota (Speed Insights free)** | Collection **pauses**; sites keep running (no outage). |
| **Quota (Web Analytics Pro)** | Events continue and are **billed** ($/events) — does not cut the site. |
| **User-visible empty/error** | None in Cadenza UI — failures are silent by design. |

## Requirements

1. Install `@vercel/analytics` and `@vercel/speed-insights` in `admin-portal`; render `<Analytics />` and `<SpeedInsights />` from `@vercel/analytics/next` and `@vercel/speed-insights/next` in `admin-portal/src/app/[locale]/layout.tsx` (or the true root layout if the app adds one — cite the layout that wraps all locales).
2. Admin `beforeSend` (Web Analytics, and Speed Insights if supported): strip or redact sensitive query keys (e.g. `token`, `code`, `access_token`, `refresh_token`, `session_id`, Stripe-like ids) and replace UUID path segments used as resource ids with a placeholder (e.g. `[id]`) so Analytics URLs do not store raw ids. Return `null` for `/auth/*` callback URLs if they still contain secrets after redact. Cite Vercel docs on redacting sensitive data / `beforeSend` ([Advanced Web Analytics Config](https://vercel.com/docs/analytics/package), [Privacy](https://vercel.com/docs/analytics/privacy-policy)).
3. Landing: keep existing insights script on EN+ES index; add Speed Insights script on both. Do not remove the existing insights tag.
4. Cost control: production-only collection; optional Speed Insights `sampleRate` if traffic grows; no Web Analytics Plus / Speed Insights Plus unless Gabriel opts in.
5. Manual enablement checklist for Gabriel (both projects) in `tasks.md`.

## Acceptance criteria

- [ ] **AC-UX-1..5:** No Cadenza nav item; silent collection; production preference; documented pause vs bill behavior.
- [ ] **AC-1:** Admin root locale layout includes `<Analytics />` and `<SpeedInsights />` after packages are added.
- [ ] **AC-2:** Admin `beforeSend` redacts sensitive query params / ids (unit-test the redact helper).
- [ ] **AC-3:** `landing-page/index.html` and `landing-page/es/index.html` include both `/_vercel/insights/script.js` and `/_vercel/speed-insights/script.js`.
- [ ] **AC-4:** Spec documents Pro plan, included quotas, overage behavior, and stay-within-limits recommendations with **dated** official doc citations.
- [ ] **AC-5:** `tasks.md` includes Gabriel's manual dashboard enablement for `cadenza.app` and `cadenza.web`.
- [ ] **AC-6:** Implementation does not flip Vercel project settings from CI/agent; no secrets printed.

## Plan / limits / cost (summary)

**Team plan (confirmed 2026-12-14):** Vercel team **agasocial**, plan **Pro** (`vercel teams ls`). Projects: `cadenza.app`, `cadenza.web`.

### Web Analytics (Pro)

Source: [Pricing for Web Analytics](https://vercel.com/docs/analytics/limits-and-pricing) — **Last updated August 25, 2026** (fetched for this spec).

| Item | Pro |
|------|-----|
| Included events / month | **None** listed for base Pro (Hobby has 50k; Pro table shows None) |
| Overage | **$0.03 per 1K events** |
| On limit | Pro is **billed** for collected events (does **not** pause like Hobby). Subject to Pro monthly usage credit / Spend Management. |
| Reporting window | 12 months (24 with Web Analytics Plus add-on, $10/team/mo) |
| Usage scope | Events **shared across all projects** on the team |

### Speed Insights

Source: [Limits and Pricing for Speed Insights](https://vercel.com/docs/speed-insights/limits-and-pricing) — **Last updated September 23, 2026**.

| Item | Free Speed Insights (recommended) | Speed Insights Plus |
|------|-----------------------------------|---------------------|
| Price | Free on all plans | $10 / project / month on Pro + event usage |
| Included | **10,000 events over the last 30 days**, shared across the team | None included on Pro |
| Overage | N/A on free tier | $0.65 per 10,000 Plus events on Pro |
| On limit (free) | Collection **pauses** ≥14 days while rolling usage stays high; **sites keep running**; no overage charge | Continues with billing |
| Metrics | Real Experience Score (RES) | Full CWV, richer breakdowns |

### Recommendations to stay within limits

1. **Production only** — avoid collecting preview/dev (`mode="production"` or rely on auto + do not enable on every preview).
2. **Do not buy Plus add-ons** until free/base data is insufficient.
3. **Speed Insights `sampleRate`** (e.g. `0.5` or lower) if approaching 10k/30d across the team — see [Speed Insights package / sampleRate](https://vercel.com/docs/speed-insights/package).
4. **Exclude noisy routes** via `beforeSend` (health, auth callbacks, next internals if they appear).
5. **Two projects share** Web Analytics billing and Speed Insights free pool — monitor team Usage → Observability.
6. Ask Gabriel to set **Spend Management** alerts on the agasocial team (ops recommendation; not automated here).

## Open questions

| # | Question | Recommendation |
|---|----------|----------------|
| OQ-1 | Enable Web Analytics Plus ($10/team)? | **No** for v1 — base Pro usage pricing is enough; revisit if custom events / UTM needed. |
| OQ-2 | Enable Speed Insights Plus ($10/project)? | **No** for v1 — stay on free 10k/30d RES; add `sampleRate` if nearing limit. |
| OQ-3 | Scripts on privacy/terms/support HTML too? | **No** — index EN/ES only to save events. |
| OQ-4 | Initial Speed Insights `sampleRate`? | Start at **1.0** (default); lower if Usage approaches free cap. |
| OQ-5 | Exact Pro "included credit" dollar amount for Analytics events? | Treat as **open**: docs say Pro is charged per event subject to monthly usage credit. **Recommendation:** Gabriel confirms current credit / Spend Management in dashboard; assume every event can cost $0.03/1K. |

## As built

_(fill after implementation)_
