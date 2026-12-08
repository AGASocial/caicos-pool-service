# KAN-162 — Move the admin technician map from MapLibre to Mapbox

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-162 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-64](https://agasocial.atlassian.net/browse/KAN-64) (live status board, a sibling card on Hoy; not this ticket); [KAN-210](https://agasocial.atlassian.net/browse/KAN-210) (all-properties route map, future; not built); [KAN-213](https://agasocial.atlassian.net/browse/KAN-213) (navigation IA) |
| **Status** | Built |
| **PR** | [#109](https://github.com/AGASocial/caicos-pool-service/pull/109) squash `c647355` → `develop`; [#110](https://github.com/AGASocial/caicos-pool-service/pull/110) merge `5a1df6f` → `main` |

> Privacy: no customer or staff data in this file. Details in Jira. This repo is public.
>
> No secrets here: no Mapbox tokens. Only env var **names** and non-secret style URLs.

On 2 Nov 2026 Gabriel approved using MapLibre for now and **Mapbox later**. KAN-162 is that later step, for the **admin web dashboard only** (not the mobile app). Production / `main` only with Gabriel's OK.

**Key finding (8 Dec 2026):** the Mapbox path is **already built** on `develop`. `TechnicianMap` picks Mapbox when `NEXT_PUBLIC_MAPBOX_TOKEN` is a public `pk.` token, and otherwise uses MapLibre + OpenFreeMap. **No env var with "MAP" in its name exists in Vercel** (checked by name only), so production runs MapLibre today. KAN-162 is mostly: Gabriel creates a URL-restricted public token and sets it in Vercel, plus a small code gap-fill so a bad token, a blocked request, or a Mapbox outage **falls back to MapLibre** instead of showing a blank map.

This docs branch adds no application code, no migration, and no Vercel / Supabase / Mapbox setting.

## What already exists on `develop` (inventory, 8 Dec 2026)

### The Hoy technician map (in scope)

| Piece | Today |
|-------|-------|
| **Where** | Admin portal, **Today / Hoy** (`/[locale]/dashboard`), card **Technician map / Mapa de técnicos**, above the KAN-64 live status board. Rendered only when `!isTechnicianView` (`DashboardClient.tsx`). |
| **Wrapper** | `admin-portal/src/components/dashboard/TechnicianMap.tsx`: client-only (`next/dynamic`, `ssr: false`). Loads technician locations (`cadenza_technician_locations`) and today's jobs (`cadenza_service_jobs` with property lat/lng), subscribes to Supabase Realtime filtered by `company_id`. Header has title, **Live / En vivo** badge, legend and count. `data-testid="technician-map"` and `data-provider="maplibre" \| "mapbox"`. |
| **Provider choice** | `resolveMapProvider()` in `admin-portal/src/lib/technician-map.ts`: if `NEXT_PUBLIC_MAPBOX_TOKEN` starts with `pk.` → `{ kind: 'mapbox', style: 'mapbox://styles/mapbox/streets-v12' }`; otherwise `{ kind: 'maplibre', style: 'https://tiles.openfreemap.org/styles/liberty' }`. An empty value or an `sk.` (secret) token → MapLibre. |
| **Two canvases** | `TechnicianMapMaplibre.tsx` (`react-map-gl/maplibre`) and `TechnicianMapMapbox.tsx` (`react-map-gl/mapbox`), each 11 lines. Both render the shared `TechnicianMapCanvas.tsx`. |
| **Shared canvas** | Markers: one dot per technician (colour by today's status: on the way blue, on site amber, done green, pending gray; faded if older than 10 min), diamond pins for today's stops. Zoom control top-right, compact attribution. `fitBounds` to all points; default centre Davie, FL when there are no points. |
| **Dependencies** | `mapbox-gl ^3.34.1`, `maplibre-gl ^5.24.0`, `react-map-gl ^8.1.3` (package.json). Both engines are already installed and both dynamic chunks are already built. |
| **Empty state** | Overlay at the bottom: "No technician locations yet / Aún no hay ubicaciones de técnicos". |
| **Loading** | Centred spinner while data loads / the chunk loads. |
| **Error handling** | Data errors are only `console.error`. **No `onError` on the map**, so a Mapbox 401/403 (bad or URL-blocked token) or a style/tile failure would leave a blank or grey map. **Gap.** |
| **Tests** | Unit `src/lib/__tests__/technician-map.test.ts` (provider choice: no token / empty / `sk.` → MapLibre; `pk.` → Mapbox). Component `TechnicianMapCanvas.test.tsx`. Playwright `e2e/tech-map.spec.ts` (QA admin login, mocked REST + realtime; asserts `data-provider="maplibre"`). |
| **Docs** | `docs/DEMO.md`: "MapLibre + OpenFreeMap by default (free, no key). If `NEXT_PUBLIC_MAPBOX_TOKEN` (a public `pk.` token, URL-restricted to the portal domains) is set, it switches to Mapbox GL / Streets." |
| **Env vars** | `vercel env ls` (names only): **no** `NEXT_PUBLIC_MAPBOX_TOKEN` and no other map-related name, in any environment. |

### Other map usages (out of scope)

| Usage | Library / service | Decision |
|-------|-------------------|----------|
| Routes → **Map** tab (`/routes?tab=map`) | Not built. KAN-213 hides it and redirects to the list until KAN-210 ships. | Out of scope (KAN-210). If built later, reuse the same provider switch. |
| Technician app | No map SDK (`expo-location` only, for the photo-overlay reverse geocode on the device). The "Directions" button opens the phone's own maps app. | Out of scope (ticket: admin web only). |
| Geocoding / directions APIs | None in the repo. Property coordinates are stored in `cadenza_properties.lat/lng`. | Not relevant. No Mapbox Geocoding or Directions cost. |

## Análisis UX previo

### Usuario y momento

The **office** (owner, admin, operations) opens **Hoy** at the start of the day or during the day to see where each technician is and today's stops on a map, then reads the live status board below. Technicians do not see this map. The map provider change must be invisible to the office: same card, same dots, same pins, same live updates. Only the basemap look changes (OpenFreeMap "liberty" → Mapbox "Streets v12").

### Job story

When I check where my technicians are during the day, I want the map to load reliably and look clear, so that I can see who is on the way or on site without thinking about which map provider is behind it.

### Flujo

1. The office user logs in and lands on **Hoy** (`/dashboard`).
2. The card loads data (locations + today's jobs) and shows a spinner, then the map.
3. Provider: with a valid public token → Mapbox Streets; without one, or if Mapbox fails to load → MapLibre + OpenFreeMap.
4. Dots move live through Supabase Realtime. Hover shows technician name and status.
5. If Mapbox fails (invalid token, URL restriction 403, outage, quota/billing block), the card quietly switches to MapLibre. The office still sees the technicians. No error toast is needed, but a small note may appear for admins (question 5).

### Dónde vive en la navegación

- **Existing location only:** Hoy / `/dashboard`, first card in the office view, above the live status board. **No new menu item, no new route, no settings screen.**
- Not shown to technicians (`isTechnicianView`).

### Wireframe (texto)

1280 px — Hoy, office view:

```
Hoy
[ KPI ] [ KPI ] [ KPI ] [ KPI ]
┌──────────────────────────────────────────────────────────────┐
│ 🗺 Technician map   ● Live                  ● On the way ● On site │
│   Live technician positions and today's stops  ● Done ● Pending   │
│                                              3 technicians · 8 stops │
│ ┌──────────────────────────────────────────────────────────┐ │
│ │                                          [+]             │ │
│ │        ● tech          ◆ stop                            │ │
│ │              ◆ stop        ● tech                        │ │
│ │   ◆ stop                          ● tech                 │ │
│ │                                          [–]  © Mapbox © OSM │ │
│ └──────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
┌ Live status board (KAN-64) ───────────────────────────────────┐
```

375 px — stacked; legend and count wrap under the title; map keeps its height (420 px) full width; zoom control stays inside the map; attribution compact bottom-right; no horizontal overflow.

Fallback (any width): same card, same dots and pins, basemap from OpenFreeMap. Nothing else moves.

### Estados: vacío / carga / error / prohibido / solo lectura

| State | What the office sees | Notes |
|-------|----------------------|-------|
| **Loading** | Card title and legend visible; centred spinner in the map area. | Unchanged. |
| **Empty** (no technician locations) | Map with default centre + overlay "No technician locations yet / Aún no hay ubicaciones de técnicos". | Unchanged. |
| **Data error** (locations/jobs query fails) | Today: logged to console only; the map shows as empty. | Out of scope to redesign; noted as a possible follow-up. |
| **Missing token** | MapLibre + OpenFreeMap. | Already implemented (`resolveMapProvider`). |
| **Invalid token / URL not allowed (401/403)** | **Target:** automatic fallback to MapLibre + OpenFreeMap, same dots/pins. Today: blank/grey Mapbox canvas (**gap**). | Gap-fill in the product PR. |
| **Mapbox outage / network blocked (ad-blockers)** | **Target:** fallback to MapLibre. | Same gap-fill. |
| **Free tier reached** | Mapbox does **not** switch the map off at 50,000 loads; it bills per 1,000 loads above it (pay-as-you-go). Only a billing problem on the account (for example failed payment) would block requests. **Target:** if Mapbox refuses requests, fallback to MapLibre. | Cost section. |
| **WebGL not available** | Both engines need WebGL; the map cannot render. | Rare; out of scope. |
| **Technician role** | Map card not rendered. | Unchanged. |
| **Read-only company** | Map stays visible (view-only by nature). | Unchanged. |

### Copy (en / es)

Existing keys, unchanged: `techMapTitle` (Technician map / Mapa de técnicos), `techMapDescription`, `techMapLive`, `techMapNoLocations`, `techMapCount`.

Optional new key (question 5), only if Gabriel wants a visible hint:

| Key | en | es |
|-----|----|----|
| `techMapFallbackNote` | Showing the standard map. | Mostrando el mapa estándar. |

### ¿Lo puede hacer el agente de operaciones?

No. The ops agent does not configure map providers or tokens.

### Criterios UX

- **AC-UX-1:** No new menu item or route. The map stays on Hoy / `/dashboard`, office view only. Asserted in `Navigation.test.tsx` (unchanged) and the E2E.
- **AC-UX-2:** With Mapbox active, the card shows the same technician dots, stop pins, colours, legend, Live badge, count, hover tooltips, zoom control and live updates as with MapLibre.
- **AC-UX-3:** Empty and loading states are unchanged. A missing, invalid or blocked token, or a Mapbox failure, falls back to MapLibre without a blank map and without an error toast.
- **AC-UX-4:** 1280 px and 375 px layouts unchanged: legend/count wrap, map full width, no horizontal overflow, attribution visible (Mapbox requires its logo/attribution; OpenFreeMap requires attribution).
- **AC-UX-5:** en/es parity for any new string (only the optional fallback note).

## Problem

The Hoy technician map runs on MapLibre with OpenFreeMap tiles (free, no key, no SLA). Gabriel wants Mapbox for its basemap quality and support. The code for Mapbox already exists behind `NEXT_PUBLIC_MAPBOX_TOKEN`, but the token is not configured in Vercel, and there is no runtime fallback if Mapbox rejects the token or fails. Turning Mapbox on without a fallback could leave the office with a blank map.

## Scope

### In scope

- Make the Hoy technician map use **Mapbox GL JS v3** (via the existing `react-map-gl/mapbox` canvas) when a valid, URL-restricted public token is set.
- **Runtime fallback to MapLibre + OpenFreeMap** when the token is missing or not `pk.`, and when Mapbox reports an error (auth 401/403, style load failure, network failure).
- Document how Gabriel creates and scopes the public token (URL restrictions) and sets `NEXT_PUBLIC_MAPBOX_TOKEN` in Vercel himself.
- Costs: Mapbox GL JS map loads vs current OpenFreeMap ($0).
- Tests: unit (provider + fallback), component, Playwright E2E with a mocked Mapbox style endpoint (no real token needed in CI).

### Non-goals

- Technician app, routes Map tab (KAN-210), live status board (KAN-64).
- Mapbox Geocoding, Directions, Search, Navigation SDK.
- Custom Mapbox Studio styles (use the standard `streets-v12` unless Gabriel wants another).
- Creating a Mapbox account or token, or setting Vercel env vars (Gabriel does these).
- Removing MapLibre from the bundle (it stays as the fallback).
- Migrations or database changes.

## Requirements

1. **Provider.** Mapbox GL JS **v3** through `react-map-gl/mapbox` (already installed), style `mapbox://styles/mapbox/streets-v12` unless Gabriel picks another.
2. **Token.** Public token `pk.` only, in `NEXT_PUBLIC_MAPBOX_TOKEN`. A secret `sk.` token is never used and is ignored by `resolveMapProvider`. The token is created by Gabriel with public scopes (`styles:read`, `fonts:read`; `styles:tiles` only if needed) and **URL restrictions**.
3. **Fallback.** Missing / empty / non-`pk.` token → MapLibre. Mapbox `onError` (401/403/style error) or a load timeout → switch that render to the MapLibre canvas, keeping markers. No blank map.
4. **Parity.** Dots, pins, colours, legend, Live badge, count, tooltips, fit-bounds, realtime updates are identical across providers.
5. **Attribution.** Keep the compact attribution control (Mapbox logo/attribution and OpenStreetMap credit must remain visible).
6. **No secrets in repo.** Env var name only. Token value never in code, docs, Jira, chat or logs.
7. **No new navigation.**
8. **Environments.** Production token restricted to `admin.cadenzaops.com`. Preview: either a separate token that allows the Vercel preview domain, or no token (Preview stays on MapLibre). Local: MapLibre, or a separate dev token allowing `localhost`.

## Acceptance criteria

- **AC-1.** With `NEXT_PUBLIC_MAPBOX_TOKEN` unset or not starting with `pk.`, the Hoy map renders with MapLibre + OpenFreeMap (`data-provider="maplibre"`), exactly as today.
- **AC-2.** With a valid public `pk.` token, the Hoy map renders with Mapbox GL JS v3 and the Streets style (`data-provider="mapbox"`), and Mapbox style/tile requests succeed (HTTP 200).
- **AC-3.** With Mapbox active, technician dots, stop pins, colours, legend, Live badge, count, tooltips, fit-bounds and realtime movement behave as with MapLibre.
- **AC-4.** If Mapbox fails to load (invalid token, 401/403 from URL restriction, style/tile error, network failure), the card switches to MapLibre + OpenFreeMap and still shows the dots and pins. No blank map.
- **AC-5.** The token is read only from `NEXT_PUBLIC_MAPBOX_TOKEN`. No token value is committed. `sk.` values are ignored.
- **AC-6.** Attribution stays visible for both providers.
- **AC-7.** Technician role does not see the map. Other companies' technicians never appear (existing RLS + company filter unchanged).
- **AC-8.** Playwright E2E against Development / preview, QA users only: (a) no token → `data-provider="maplibre"`; (b) token present + Mapbox requests stubbed → `data-provider="mapbox"` and dots/pins render; (c) token present + Mapbox stub returns 401/403 → falls back to `maplibre` with dots/pins; (d) 375 px no horizontal overflow. Screenshots at 1280 and 375; MP4 on `e2e-media` in the product PR.
- **AC-9.** No migration, no Supabase change. Vercel env var set only by Gabriel.
- **AC-UX-1…5.** As in Análisis UX previo.

## Data model & API

No database or API changes. Configuration only:

| Where | Name | Value (non-secret description) |
|-------|------|-------------------------------|
| Vercel `cadenza.app` → Environment Variables | `NEXT_PUBLIC_MAPBOX_TOKEN` | Public `pk.` token created by Gabriel, URL-restricted. Production: yes. Preview: optional separate token or unset. |
| Code constants | `MAPBOX_STREETS` | `mapbox://styles/mapbox/streets-v12` |
| | `OPENFREEMAP_LIBERTY` | `https://tiles.openfreemap.org/styles/liberty` (fallback) |

`NEXT_PUBLIC_` values are inlined at **build time**, so adding or changing the token needs a **redeploy**.

## Costs (public list prices, checked 8 Dec 2026)

Sources: [Mapbox pricing](https://www.mapbox.com/pricing) (Mapbox GL JS (Map Loads), Directions API, Temporary Geocoding API), [Mapbox token management](https://docs.mapbox.com/accounts/guides/tokens/) (URL restrictions), [Mapbox Terms of Service](https://www.mapbox.com/legal/tos) (licensing), [OpenFreeMap](https://openfreemap.org/) and [OpenFreeMap ToS](https://openfreemap.org/tos/) (updated 24 Nov 2026). Excludes tax.

### Mapbox GL JS — map loads (pay-as-you-go)

A **map load** is counted every time Mapbox GL JS initializes on a page. It includes unlimited vector/raster tile requests for that map.

| Monthly map loads | Cost per 1,000 |
|-------------------|----------------|
| Up to 50,000 | **Free** |
| 50,001 – 100,000 | $5.00 |
| 100,001 – 200,000 | $4.00 |
| 200,001 – 1,000,000 | $3.00 |
| 1,000,001 – 5,000,000 | $2.50 |
| 5,000,001+ | Contact sales |

Alternative billing: **Mapbox GL JS (Map Seats)**, per monthly active user: up to 3 free, 4–125 users $4.00 per seat. Not recommended: at our size it costs more than map loads.

Other Mapbox APIs (not used by this ticket): Directions 100,000 requests/month free, then $2.00 per 1,000. Temporary Geocoding 100,000/month free, then $0.75 per 1,000.

### Volume estimate

- **Vercel Web Analytics is not enabled** for `cadenza.app` (the read tool returned `web_analytics_not_enabled`), so there are no page-view numbers for `/dashboard`.
- **Supabase (read-only, aggregate counts, no names), 8 Dec 2026:**
  - Office users (owner / admin / operations) in total: 16 profiles, of which 12 belong to QA-like accounts.
  - Office users in companies that are **not** QA/test-named: **4**, and only **1** of them signed in during the last 30 days.
  - Companies: 111 total. Almost all are QA/E2E leftovers (QA-named). About **2** are real companies.
- **Estimate:** each office visit to Hoy initializes the map once. Assume **4 office users × 22 working days × 10 Hoy loads per day = 880 map loads / month** (generous: it counts every reload and client-side navigation back to Hoy). Preview and CI runs: if Preview has no token, 0 Mapbox loads; if it has a token, a few hundred more at most.

| Scenario | Map loads / month | Mapbox GL JS cost | Current MapLibre + OpenFreeMap cost |
|----------|-------------------|-------------------|--------------------------------------|
| Current (≈ 880) | 880 | **$0** (inside 50,000 free) | **$0** (free, no limits, no SLA) |
| 10× (≈ 8,800) | 8,800 | **$0** | $0 |
| Break-even | 50,000 | $0; above it $5.00 per 1,000 (e.g. 60,000 → $50) | $0 |

To pass 50,000 loads/month we would need roughly **57× the current estimate**, about 227 office users at 10 loads a day. **Expected cost: $0/month** now and at 10×.

### Licensing note (tracking)

The ticket asks to review usage restrictions such as tracking. Mapbox's Terms of Service require a separate **Commercial Application License** for apps **related to vehicle usage** (apps primarily intended for use inside vehicles, or in a vehicle system) and for some B2B categories (business intelligence/analytics, sales performance management, cloud databases, real estate). The Hoy map is an office web dashboard that shows technician positions sent by the technicians' phones. It does not run in a vehicle and is not a BI tool. Mapbox also markets GL JS for asset-tracking dashboards. My reading is that the standard pay-as-you-go terms apply, but this is not legal advice. If Gabriel wants certainty, he can ask Mapbox sales (question 7).

## Mapbox token (Gabriel creates and pastes it himself)

1. Gabriel signs in to (or creates) the Mapbox account. **The agent does not create accounts or tokens.**
2. Mapbox → **Tokens** → **Create a token**. Do **not** use the default public token (it cannot have URL restrictions).
3. Public scopes: `styles:read`, `fonts:read` (add `styles:tiles` only if Mapbox asks for it). No secret scopes.
4. **URL restrictions** (no wildcards; subdomains of an allowed domain are allowed):
   - Production: `admin.cadenzaops.com`
   - Preview (optional): the project's Vercel preview domain, e.g. the specific preview host, or a separate preview token. `vercel.app` would allow every Vercel site, so prefer a project-specific host or leave Preview on MapLibre.
   - Local dev: separate token with `localhost`, or keep MapLibre locally.
5. Gabriel pastes the token into Vercel → project `cadenza.app` → Settings → Environment Variables → `NEXT_PUBLIC_MAPBOX_TOKEN` (Production; Preview optional) through the masked field. Never in chat.
6. **Redeploy** (the value is inlined at build time).
7. Check Hoy: `data-provider="mapbox"` in the card, and Mapbox requests return 200 in the browser network tab.

## Rollback

1. Remove `NEXT_PUBLIC_MAPBOX_TOKEN` from Vercel (or set it empty) and **redeploy**. The map goes back to MapLibre + OpenFreeMap. No code revert needed.
2. If the fallback code itself misbehaves, revert the product PR.
3. Optionally delete the Mapbox token in the Mapbox dashboard.
4. No database rollback.

## Edge cases

- **`sk.` token pasted by mistake:** ignored → MapLibre. Never ship a secret token to the browser.
- **Privacy blockers (Brave Shields, Ghostery) or `noreferrer` policies:** Mapbox says URL-restricted tokens can be blocked for these users. Fallback to MapLibre covers it.
- **Token rotated:** old token stops working → fallback until the new one is deployed.
- **Preview builds:** without a preview token, previews show MapLibre. E2E in CI must not depend on a real Mapbox token (stub Mapbox requests).
- **Realtime updates after fallback:** markers must stay live after switching providers.
- **Bundle size:** both engines ship today as separate dynamic chunks, so only the chosen one loads. Fallback loads the MapLibre chunk on demand.

## Preguntas abiertas para Gabriel

1. **Use the Mapbox path that is already in the code (react-map-gl with Mapbox GL JS v3, style `streets-v12`), switched on by `NEXT_PUBLIC_MAPBOX_TOKEN`?**
   **Recommendation:** Yes. No rewrite. The product PR only adds the runtime fallback and tests.

2. **Keep MapLibre + OpenFreeMap as the automatic fallback (missing/invalid token, 403, outage)?**
   **Recommendation:** Yes. The office never sees a blank map, and rollback is just removing the env var.

3. **Token: a new public `pk.` token (not the default), scopes `styles:read` + `fonts:read`, URL-restricted to `admin.cadenzaops.com`, created and pasted by you in Vercel?**
   **Recommendation:** Yes. Production only at first. Preview and local stay on MapLibre unless you want a separate preview/dev token.

4. **Basemap style: Mapbox Streets v12, or another (Light, Outdoors, a custom Studio style)?**
   **Recommendation:** Streets v12. It is closest to the current OpenFreeMap look and needs no Studio work.

5. **Show a small note when the fallback is active ("Showing the standard map")?**
   **Recommendation:** No visible note for the office. Log a console warning only. The office does not need to know the provider.

6. **Production / `main`: release only after your OK, as the ticket says?**
   **Recommendation:** Yes. Merge to `develop` first, check the preview (MapLibre unless a preview token exists), then release to `main` with your OK, then you add the token and redeploy.

7. **Licensing / tracking: accept the reading that the office dashboard is not "vehicle usage" and standard pay-as-you-go applies?**
   **Recommendation:** Yes for now. If you want certainty, ask Mapbox sales before production. Nothing in the pricing suggests extra fees at our volume.

8. **Remove MapLibre from the project later?**
   **Recommendation:** No. Keep it as the fallback.

## AC → test traceability

| AC | Tests |
|----|--------|
| AC-1 | Unit `technician-map.test.ts` (no token / empty / `sk.` → MapLibre); Playwright (a) |
| AC-2 | Unit (`pk.` → Mapbox); Playwright (b) with Mapbox style/tile requests stubbed |
| AC-3 | Component `TechnicianMapCanvas.test.tsx` (shared markers); Playwright (b) checks dots/pins and a realtime move |
| AC-4 | New unit/component test: Mapbox `onError` → provider becomes MapLibre; Playwright (c) stubbed 401/403 |
| AC-5 | Unit for `sk.`; secret scan of the diff |
| AC-6 | Playwright screenshots show attribution (visual check) |
| AC-7 | Existing technician-view check; existing RLS unchanged |
| AC-8 | `admin-portal/e2e/tech-map.spec.ts` extended with (a)–(d), QA users only; screenshots 1280/375; MP4 on `e2e-media` |
| AC-9 | `git diff --stat` shows no `supabase/migrations` |
| AC-UX-1…5 | Navigation test, 375/1280 screenshots, i18n parity |

## As built

- **What shipped:** a runtime fallback for the Hoy technician map, plus a production switch to Mapbox.
  - **Fallback:** with a `pk.` token the map starts on Mapbox Streets v12 and switches to MapLibre + OpenFreeMap, with the same technicians, pins and realtime, when Mapbox answers 401/403, when the style or network fails before the first load, or when it has not loaded after 10 s. After a successful load only 401/403 trigger it. It logs `console.warn('technician map: Mapbox unavailable, falling back to MapLibre', <auth_401|auth_403|style_error|timeout>)` only: no token, no URL, no visible notice, no new strings. `data-provider` shows the provider on screen.
  - **Code:** `src/lib/technician-map.ts` (`effectiveProvider`, `isMapboxAuthOrStyleError`), `TechnicianMap.tsx` (`mapboxFailed`, 10 s timeout that starts once the canvas is mounted), `TechnicianMapCanvas.tsx` (optional `onError`/`onMapLoaded`), `docs/DEMO.md`.
  - **Production:** Gabriel set `NEXT_PUBLIC_MAPBOX_TOKEN` in Vercel Production, so the build of #110 serves Hoy on Mapbox Streets v12. Verified on `admin.cadenzaops.com` as a throwaway QA owner: `data-provider="mapbox"`, style `200`, no 401/403 and no fallback warning. Screenshots below.
- **PR:** [#109](https://github.com/AGASocial/caicos-pool-service/pull/109) squash `c647355` → `develop`; [#110](https://github.com/AGASocial/caicos-pool-service/pull/110) merge `5a1df6f` → `main`.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-162
- **Notes / deltas from this spec:**
  - The spec asked for a new public token with `styles:read` + `fonts:read`, URL-restricted to `https://admin.cadenzaops.com`. Gabriel used the **default public token** of the Mapbox account instead (no card, limited use). Mapbox does not allow URL restrictions on the default token, so it works from any origin. Because it ships in the client bundle, anyone can copy it; keep the account without a card or rotate to a restricted token later.
  - Rollback: remove `NEXT_PUBLIC_MAPBOX_TOKEN` in Vercel and redeploy (the value is baked in at build). The map returns to MapLibre + OpenFreeMap. No code or DB change.
  - No migration, no Caicos data, no new i18n keys.
  - Tests: Jest 122 suites / 1099 tests. `e2e/tech-map.spec.ts` 6 cases on Development with a throwaway `qa-billing-*` owner, Mapbox stubbed with the fake token `pk.e2e-stub-token-not-real` (no real request forwarded): (a) no token → MapLibre; (b) token + stub → Mapbox with dots, pins and realtime move; (c)/(c2) style 401/403 → fallback, markers and realtime survive; (d) 375 px no overflow. In CI only the known Stripe-webhook flakes failed (billing-dunning, billing-stripe #5) and #109 was merged with `--admin`.
  - Video: https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-162-mapbox-technician-map.mp4
  - Screenshots (`e2e-media`): `kan-162-mapbox-technician-map-1280.png`, `-375.png`, `-1280-mapbox.png`, `-1280-fallback.png`, and production `-prod-1280.png`, `-prod-375.png`.
