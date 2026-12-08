# KAN-162 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-162 |
| **Status** | Drafted — awaiting Gabriel's approval of `spec.md` |

Docs first. **No product code, no migration, no Vercel / Supabase / Mapbox changes from this docs branch.**

## Architecture (already on `develop`)

1. **`TechnicianMap.tsx`** (Hoy / `/dashboard`, office view only): loads `cadenza_technician_locations` and today's `cadenza_service_jobs` (with property lat/lng), subscribes to Realtime by `company_id`, and renders the header (title, Live badge, legend, count) and the map area (spinner, empty overlay).
2. **Provider switch:** `resolveMapProvider(process.env.NEXT_PUBLIC_MAPBOX_TOKEN)` → Mapbox (`mapbox://styles/mapbox/streets-v12`) when the value starts with `pk.`, else MapLibre (`https://tiles.openfreemap.org/styles/liberty`).
3. **Canvases:** `TechnicianMapMapbox.tsx` and `TechnicianMapMaplibre.tsx` wrap `react-map-gl/mapbox` and `react-map-gl/maplibre`, and share `TechnicianMapCanvas.tsx` (markers, fit bounds, zoom, attribution). Both are lazy (`next/dynamic`, `ssr: false`).
4. **Gap:** no map `onError` handling. A Mapbox auth/style failure shows a blank map instead of falling back.
5. **Env:** no `NEXT_PUBLIC_MAPBOX_TOKEN` in Vercel (names checked) → production uses MapLibre.

## Proposed work after approval (small gap-fill, no migration)

1. **Runtime fallback.** In `TechnicianMap`, keep a `providerFailed` state. Pass an `onError` handler into the Mapbox canvas (`<Map onError>` from react-map-gl). On an error before the style loads (401/403, style/tile failure), set `providerFailed = true` and render the MapLibre canvas with the same `technicians` / `jobs`. Add a load timeout (for example 10 s without `onLoad`) as a second trigger. `data-provider` reflects the provider actually shown. Optional console warning (no visible note, question 5).
2. **Provider resolver.** Keep `resolveMapProvider` as is (only `pk.`). Add a helper such as `effectiveProvider(resolved, failed)`.
3. **Tests.**
   - Unit: resolver unchanged; fallback helper.
   - Component: Mapbox error → MapLibre canvas rendered with markers.
   - Playwright `e2e/tech-map.spec.ts`: (a) no token → maplibre; (b) token set in the dev server env + Mapbox requests stubbed (style JSON, tiles, glyphs, sprites) → mapbox, dots/pins, realtime move; (c) stubbed 401/403 → fallback to maplibre; (d) 375 px no overflow. QA users only.
4. **Docs.** Update `docs/DEMO.md` with the token steps (names only) and the fallback.
5. **Manual enablement (Gabriel).** Create the URL-restricted public token, set `NEXT_PUBLIC_MAPBOX_TOKEN` in Vercel Production, redeploy, check Hoy shows `data-provider="mapbox"`.

## Schema changes (describe only — do not apply)

None.

## Risks

| Risk | Mitigation |
|------|------------|
| Blank map if the token is invalid or URL-blocked | Runtime fallback to MapLibre (AC-4) |
| Secret `sk.` token pasted | Resolver ignores non-`pk.`; review |
| Privacy blockers break URL-restricted tokens | Fallback |
| `NEXT_PUBLIC_` inlined at build time | Redeploy after setting/removing the token |
| Preview URLs (`*.vercel.app`) and URL restrictions | Preview stays on MapLibre, or a separate preview token |
| Licensing (tracking / vehicle usage) | Office web dashboard, not in-vehicle; ask Mapbox if unsure (question 7) |
| Cost | ~880 loads/month vs 50,000 free; $0 |

## Test plan

- Unit: provider resolver, fallback helper.
- Component: Mapbox `onError` → MapLibre canvas; markers preserved.
- Playwright: tech-map spec (a)–(d); screenshots 1280 and 375; MP4 on `e2e-media`.
- `npm run lint`, `tsc --noEmit`, Jest, `npm run build` in `admin-portal/`.
- web-design-guidelines only if UI copy changes (optional note).

## Rollout

- **Now:** this docs branch only. No PR.
- **Gate:** Gabriel approves `spec.md` (questions 1–8). ADRs → Accepted.
- **After approval:** product PR → `develop` (fallback + tests). Preview shows MapLibre unless a preview token exists. **Release `develop` → `main` only with Gabriel's OK.** Then Gabriel adds the token in Vercel Production and redeploys. Verify Hoy uses Mapbox and that the fallback works with a deliberately wrong token in a preview (optional). Fill As built.
