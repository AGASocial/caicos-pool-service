# KAN-285 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-285 |
| **Status** | Draft — rescoped 2026-12-15 to Speed Insights only |

## Approach

1. Docs first; Gabriel approves free-only posture (ADR-005) and landing insights removal.
2. After approval, on an implementation branch (not this docs worktree):
   - `npm install @vercel/speed-insights` in `admin-portal` (**not** `@vercel/analytics`).
   - Add `<SpeedInsights />` to `admin-portal/src/app/[locale]/layout.tsx`.
   - Optional: pure redact helper + `beforeSend` if the package version supports it; unit-test the helper.
   - Landing: remove `/_vercel/insights/script.js` from all HTML that has it; add `/_vercel/speed-insights/script.js` to EN+ES **index** only.
3. Gabriel manually enables **Speed Insights** (not Web Analytics) in Vercel for `cadenza.app` and `cadenza.web` (see `tasks.md`). Agents do **not** toggle dashboard settings or production env vars.
4. Deploy via normal `develop` → `main` flow; verify Speed Insights only after enablement + production deploy.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| Admin (`cadenza.app`) | `@vercel/speed-insights` + root layout `<SpeedInsights />` (+ optional redact) |
| Landing (`cadenza.web`) | Remove Web Analytics scripts; add Speed Insights on EN/ES index |
| Mobile | None |
| Vercel dashboard | Manual Gabriel steps — Speed Insights only |

## Code touchpoints (cite)

| Path | Role |
|------|------|
| `admin-portal/src/app/[locale]/layout.tsx` | Insert `<SpeedInsights />` only |
| `admin-portal/package.json` | Add `@vercel/speed-insights` only |
| `landing-page/index.html` | Remove insights; add speed-insights |
| `landing-page/es/index.html` | Same |
| `landing-page/privacy.html`, `terms.html`, `support.html` (+ ES privacy/terms) | Remove insights script only |
| `admin-portal/src/components/Navigation.tsx` | **Do not modify** |

## Inventory note (Web Analytics)

- **Landing:** `/_vercel/insights/script.js` is present today on seven HTML files — billable on Pro if Web Analytics is enabled. **Must remove** (AC-4).
- **Admin-portal:** no `@vercel/analytics` / `<Analytics />` — **confirmed absent**; do not add.

## beforeSend (admin, Speed Insights)

When supported by `@vercel/speed-insights`:

1. Drop query keys: `token`, `code`, `access_token`, `refresh_token`, `session_id`, `sessionId`, `auth`, `key`, `password`, `email` (query only).
2. Replace UUID-looking path segments with `[id]`.
3. If path starts with `/auth` and residual query still looks sensitive → return `null`.

If the installed version lacks `beforeSend`, document in as-built and rely on production-only + `sampleRate`.

## Cost controls (implementation defaults)

| Control | Default |
|---------|---------|
| Product | Free Speed Insights only |
| Web Analytics | Out of scope — remove landing scripts; never add package |
| sampleRate | `1` initially |
| Plus add-ons | Off |
| Custom events | None |

### Plan confirmation

- Confirmed via Vercel CLI 2026-12-14: team **agasocial** = **Pro**.
- Official Speed Insights limits cited in `spec.md` with doc dates.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Accidental Web Analytics billing | Do not enable WA; remove insights scripts; AC-1 forbids `@vercel/analytics` |
| Speed Insights free pause | `sampleRate`; shared 10k/30d across two projects |
| PII in routes | `beforeSend` when supported |
| Dashboard enablement forgotten | Gabriel checklist in `tasks.md` (Speed Insights only) |
| Agent touches Vercel | Explicit non-goal; never change dashboard or prod env |

## Test plan

- Unit: redact helper (if implemented).
- Smoke after deploy: `/login` and landing index render; no `@vercel/analytics` in admin bundle/deps.
- Grep landing HTML: zero `/_vercel/insights/script.js`; EN+ES index have speed-insights script.
- Manual: Vercel **Speed Insights** panels show data after Gabriel enablement.

## Rollout

1. Gabriel approves rescoped spec (ADR-005).
2. Implementation PR → `develop` → `main`.
3. Gabriel enables Speed Insights on both Vercel projects (not Web Analytics).
4. Spot-check Usage after 48h; adjust `sampleRate` if needed.
5. As-built.

## Migration

None. No SQL. No shared DB changes. **Monthly cost:** $0 on free Speed Insights (pause at limit, no bill).
