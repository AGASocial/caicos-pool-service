# KAN-285 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-285 |
| **Status** | Draft |

## Approach

1. Docs first; Gabriel approves cost posture (no Plus add-ons) and `beforeSend` redact list.
2. After approval, on an implementation branch (not this docs worktree):
   - `npm install @vercel/analytics @vercel/speed-insights` in `admin-portal`.
   - Add `<Analytics />` + `<SpeedInsights />` to `admin-portal/src/app/[locale]/layout.tsx` (current root for locale routes).
   - Extract a small pure `redactAnalyticsUrl(url: string): string | null` helper for unit tests; wire via `beforeSend`.
   - Update `landing-page/index.html` and `landing-page/es/index.html`: keep insights script; append speed-insights script.
3. Gabriel manually enables Web Analytics and Speed Insights in Vercel for `cadenza.app` and `cadenza.web` (see `tasks.md`). Agents do **not** toggle dashboard settings.
4. Deploy via normal `develop` → `main` flow; verify collection only after enablement + production deploy.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| Admin (`cadenza.app`) | Packages + root layout components + redact helper |
| Landing (`cadenza.web`) | Static script tags on EN/ES index HTML in **this** repo (`landing-page/`) |
| Mobile | None |
| Vercel dashboard | Manual Gabriel steps only |

## Code touchpoints (cite)

| Path | Role |
|------|------|
| `admin-portal/src/app/[locale]/layout.tsx` | Insert Analytics + SpeedInsights |
| `admin-portal/package.json` | New dependencies |
| `landing-page/index.html` | Already has insights; add speed-insights |
| `landing-page/es/index.html` | Same |
| `admin-portal/src/components/Navigation.tsx` | **Do not modify** |

## beforeSend (admin)

Recommended behavior (implement as pure helper):

1. Parse URL; drop query keys matching a deny-list: `token`, `code`, `access_token`, `refresh_token`, `session_id`, `sessionId`, `auth`, `key`, `password`, `email` (query only).
2. Replace UUID-looking path segments with `[id]`.
3. If path starts with `/auth` and residual query still looks sensitive → return `null` (drop event).
4. Optionally drop `/api/*` if those ever surface as page views (should not for App Router documents).

Speed Insights: use `beforeSend` similarly if the installed package version supports it; otherwise rely on Web Analytics redact + `sampleRate`.

## Cost controls (implementation defaults)

| Control | Default |
|---------|---------|
| Web Analytics mode | Prefer production-only (`mode="production"` or framework auto that skips local) |
| Speed Insights sampleRate | `1` initially; document knob |
| Plus add-ons | Off |
| Custom events | None in this ticket |

### Plan confirmation

- Confirmed via Vercel CLI 2026-12-14: team **agasocial** = **Pro**.
- Official limits cited in `spec.md` with doc dates.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Billing surprise on Web Analytics (Pro bills per event) | Production-only; monitor Usage; Spend Management; no custom events |
| Speed Insights free pause | `sampleRate`; two projects share 10k/30d — watch landing + admin together |
| PII in URLs | `beforeSend` redact; unit tests |
| Enabling dashboard forgotten | Explicit Gabriel checklist in `tasks.md` |
| Touching wrong worktree / project | Only `cadenza.app` / `cadenza.web`; do not change other AGA Social projects |

## Test plan

- Unit: redact helper (query strip, UUID path, auth drop).
- Smoke after deploy: layout still renders `/login`; no console errors from analytics in production.
- Manual: Vercel Analytics / Speed Insights panels show data after Gabriel enablement (may take a few page views).
- Confirm landing HTML still valid; both scripts present on EN+ES.

## Rollout

1. Gabriel approves spec (cost + redact approach).
2. Implementation PR → `develop` → `main`.
3. Gabriel enables both products on both Vercel projects.
4. Spot-check Usage after 48h; adjust `sampleRate` if needed.
5. As-built.

## Migration

None. No SQL. No shared DB changes.
