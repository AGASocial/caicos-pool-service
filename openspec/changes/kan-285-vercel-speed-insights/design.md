# Design: KAN-285

Jira: https://agasocial.atlassian.net/browse/KAN-285

> Privacy: no customer or staff data. No secrets. **No migrations.** Agents never touch Vercel dashboard or production env vars.

## UX analysis

### User and moment

End users never see chrome. Gabriel reviews RES / vitals in the Vercel dashboard after enablement.

### Job story

When we run production, we want free anonymous vitals in Vercel without paying for Web Analytics.

### Flow

1. Production load of admin or landing index.
2. Speed Insights sends anonymized vitals.
3. Gabriel opens Vercel → project → Speed Insights.

### Where it lives in navigation

**No Cadenza menu item.** Vercel dashboard only. Do not modify `Navigation.tsx`.

### Text wireframe (1280 / 375)

No product UI change at either width — only invisible root layout component (admin) and end-of-body script (landing index).

### States

| State | Behavior |
|-------|----------|
| Dashboard SI off | No-op collection; sites work |
| Preview / local | Prefer no collection |
| Free quota hit | Collection pauses; sites up; no bill |
| Error | Silent in Cadenza UI |

### Copy (en / es)

None — no user-visible strings.

## Context

See proposal.md — Why. Inventory: landing already has `/_vercel/insights/script.js` on seven HTML files; admin-portal has neither analytics package. Team **agasocial** is Pro.

## Goals / Non-Goals

**Goals:**

- Free Speed Insights on admin + landing index.
- Remove billable Web Analytics scripts from landing.
- Document Gabriel-only dashboard enablement for Speed Insights.

**Non-Goals:**

- Web Analytics package/scripts/dashboard.
- Plus add-ons; mobile; nav items; agent-driven Vercel changes.

## Decisions

### ADR-005 — Free Speed Insights only (2026-12-15)

Gabriel: keep only free stats. Web Analytics on Pro bills from first event; Speed Insights free tier pauses without billing. **Decision:** SI only; remove landing insights scripts; never add `@vercel/analytics`.

### ADR-001 — Both projects, landing in monorepo

Instrument `cadenza.app` and `cadenza.web`; HTML under `landing-page/`.

### ADR-003 — Redact when supported

Optional `beforeSend` on Speed Insights for admin sensitive paths; production-oriented mode; `sampleRate` later if needed.

### ADR-004 — No Cadenza nav

Vercel dashboard only.

## Approach

| Surface | How |
|---------|-----|
| Admin | `@vercel/speed-insights` + `<SpeedInsights />` in `admin-portal/src/app/[locale]/layout.tsx` |
| Landing index | Add `/_vercel/speed-insights/script.js` |
| Landing cleanup | Delete `/_vercel/insights/script.js` from all HTML that has it |
| Vercel | Gabriel enables Speed Insights only on both projects |

## Risks / Trade-offs

| Risk | Mitigation |
|------|------------|
| Web Analytics billing if scripts remain | AC to remove insights scripts; forbid enabling WA |
| Free SI pool shared by two projects | Index-only landing scripts; `sampleRate` if near 10k/30d |
| Sensitive admin routes in payloads | `beforeSend` when package supports it |

## Migration / rollback

- **Deploy:** normal PR → develop → main; then Gabriel enables SI.
- **Rollback:** revert PR (remove SI package/component/scripts). Re-adding Web Analytics scripts is **not** part of rollback.
- **Dashboard:** Gabriel can disable Speed Insights in Vercel if needed.

## Open questions — recommendations applied

| # | Question | Recommendation |
|---|----------|----------------|
| OQ-1 | Web Analytics? | **No** (ADR-005). |
| OQ-2 | Speed Insights Plus? | **No** — free 10k/30d. |
| OQ-3 | SI on privacy/terms/support? | **No** — index only; still remove WA scripts there. |
| OQ-4 | Initial `sampleRate`? | **1.0**; lower if near cap. |
| OQ-5 | WA already on in dashboard? | Keep **off**; confirm no WA usage after script removal. |
| OQ-6 | Redact admin routes? | **Yes** when `beforeSend` supported. |
