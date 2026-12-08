# KAN-162 — Decision log

ADR-style entries. Chronological. All ADRs are **Accepted** (Gabriel approved `spec.md` on 2026-12-08).

---

## ADR-001: Mapbox GL JS v3 via react-map-gl, not plain Mapbox GL JS and not staying on MapLibre

**Status:** Accepted

### Context

The code already has two canvases built on `react-map-gl` v8: `react-map-gl/mapbox` (Mapbox GL JS v3) and `react-map-gl/maplibre` (MapLibre GL v5). They share one marker/fit-bounds component. The provider is chosen by `NEXT_PUBLIC_MAPBOX_TOKEN` (`pk.` → Mapbox).

### Options

1. **Keep the existing react-map-gl setup** and turn Mapbox on with the token.
2. Use **Mapbox GL JS v3 directly** (imperative `new mapboxgl.Map`) and drop react-map-gl for this card.
3. **Stay on MapLibre** + OpenFreeMap.

### Decision

Option 1 (proposed).

### Consequences

- Positive: no rewrite; shared markers guarantee parity; both engines already in the bundle as lazy chunks.
- Negative: two map engines remain in the dependency list (acceptable, since MapLibre is the fallback).
- Option 2 would duplicate marker logic. Option 3 contradicts Gabriel's 2 Nov 2026 decision to move to Mapbox later.

---

## ADR-002: Public token scoped with URL restrictions

**Status:** Accepted

### Context

A Mapbox public token (`pk.`) is visible in the browser. The default public token cannot have URL restrictions. URL restrictions allow only requests from listed URLs (subdomains included; no wildcards; localhost must be listed separately; some privacy blockers can block restricted tokens).

### Options

1. New public token with public scopes (`styles:read`, `fonts:read`) and URL restriction `admin.cadenzaops.com`; separate tokens for preview/local if needed.
2. Default public token, unrestricted.
3. Secret `sk.` token (never for browsers).

### Decision

Option 1 (proposed). Gabriel creates the token and sets `NEXT_PUBLIC_MAPBOX_TOKEN` in Vercel himself.

### Consequences

- Positive: limits abuse of billable requests from other sites.
- Negative: previews and privacy-blocked browsers may get 403 → handled by the fallback (ADR-003). Needs a redeploy after changes.

---

## ADR-003: Fallback is MapLibre + OpenFreeMap

**Status:** Accepted

### Context

Today a missing or non-`pk.` token already falls back to MapLibre. A Mapbox runtime error (401/403, style failure, outage) does not: there is no `onError` handler.

### Options

1. Runtime fallback to MapLibre + OpenFreeMap on Mapbox error or load timeout, plus the existing missing-token fallback.
2. Show an error message with Retry.
3. No fallback.

### Decision

Option 1 (proposed). No visible note for the office (question 5).

### Consequences

- Positive: the office always sees technicians; rollback = remove env var.
- Negative: small extra code and tests; MapLibre stays a dependency.

---

## ADR-004: Scope is the Hoy technician map only

**Status:** Accepted

### Context

Other map-like features: routes Map tab (KAN-210, not built), technician app (no map SDK; opens the phone's maps app for directions).

### Options

1. Hoy technician map only.
2. Also prepare the future routes map and the technician app.

### Decision

Option 1 (proposed), per the ticket.

### Consequences

- Positive: small, testable change.
- Negative: KAN-210 should reuse the same provider switch later.

---

## ADR-005: Basemap style Mapbox Streets v12

**Status:** Accepted

### Context

The code constant is `mapbox://styles/mapbox/streets-v12`.

### Options

1. Streets v12.
2. Light / Outdoors.
3. Custom Mapbox Studio style.

### Decision

Option 1 (proposed).

### Consequences

- Positive: standard, no Studio work, close to the current look.
- Negative: none significant.

---

## ADR-006: Production release only with Gabriel's OK

**Status:** Accepted

### Context

The ticket says PRs go to `develop`; production / `main` only with Gabriel's OK.

### Options

1. Merge to `develop`, then release to `main` after Gabriel's OK; Gabriel adds the token afterwards.
2. Release to `main` as part of the normal flow.

### Decision

Option 1 (proposed).

### Consequences

- Positive: matches the ticket.
- Negative: one extra approval step.
