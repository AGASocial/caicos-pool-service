# KAN-287 — DIRECTIONS on job detail does nothing

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-287 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-68](https://agasocial.atlassian.net/browse/KAN-68) (bug found in Maestro run); historical note in `scripts/sim-company/FINDINGS.md` #6 (was tracked as KAN-275) |
| **Status** | Draft — specs only; Gabriel approves before code |
| **PR** | _(none yet — docs branch only)_ |

> Privacy: no customer or staff data. Use QA Sim fixtures only.
> No secrets. This branch adds **no app code, no migrations, no DB writes**.

## What exists today (inventory, `origin/develop`)

| Piece | Today | Gap |
|-------|-------|-----|
| **DIRECTIONS control** | `technician-app/app/(app)/job/[id].tsx` ~L1063–1065: a styled `View` + `Text` with `t('jobDetail.directions')` (`DIRECTIONS` / i18n). **Not** a `Pressable` / `Touchable*`; **no** `onPress` | Taps do nothing |
| **Property data** | Same screen loads `cadenza_properties(customer_name, address, gate_code, lat, lng)` (~L505) | Lat/lng and address available when present |
| **Distance helper** | Haversine vs property lat/lng already used for on-site checks (~L709+) | Proves coords are in memory |
| **Linking** | `technician-app/components/ExternalLink.tsx` uses `Linking.openURL` for web-style links; job detail does not use it for maps | No maps open helper on job detail |
| **iOS Info.plist** | `technician-app/app.json` `ios.infoPlist` has camera/photos/location/mic — **no** `LSApplicationQueriesSchemes` | Needed only if `canOpenURL` checks custom map schemes |
| **QA** | `docs/qa/app-tecnico.md` §5: “DIRECTIONS (known non-interactive — note if still dead)” | Checklist already flags the bug |

### Root cause

Cosmetic button: `View` pretending to be a CTA. Confirmed in FINDINGS.md #6 and KAN-68 log (“DIRECTIONS control does nothing”).

### Evidence (KAN-68 run)

- `/Volumes/extension/agent-logs/kan-68.log` — BUG: DIRECTIONS; severity minor.
- Job detail screenshots under `/Volumes/extension/cadenza-sim/runs/2026-12-14_171815-tech1/screenshots/visit-*-detail.png`.

## Problem

Technicians see a DIRECTIONS control on every job detail card but cannot open Apple Maps / Google Maps to the pool. They must leave the app and retype the address.

## Scope

### In scope

- Make DIRECTIONS a real control that opens navigation (or a maps search) for the property.
- Prefer coordinates when `lat`/`lng` present; else address query string; clear fallback when both missing.
- Platform-appropriate URLs (iOS / Android / web) via `Linking`; document any `LSApplicationQueriesSchemes` need.
- `testID` for Maestro (e.g. `job-directions`).
- EN/ES: keep label; add error/empty copy if needed.
- Update `docs/qa/app-tecnico.md` §5 expectation.

### Non-goals

- In-app Mapbox turn-by-turn (KAN-162 is separate map work).
- Changing property geocoding / backfilling missing lat/lng in DB.
- Admin-portal menu items or migrations.
- Auto-start navigation without a user tap.

## Análisis UX previo

Required before implementation. Gabriel must approve before coding.

### Usuario y momento

- **Who:** Technician on the way to (or looking up) a stop.
- **Moment:** Job detail header — after opening a pending / en_route / in_progress / completed job from Jobs tab.
- **Not for:** Office admin portal users.

### Job story

When I open a visit and tap DIRECTIONS, I want my phone’s maps app to open to that pool’s location, so I can navigate without copying the address by hand.

### Flujo (AC-UX-1)

1. Tech opens job detail (`testID="tech-job-detail"`).
2. Sees address + **DIRECTIONS** control (`testID="job-directions"`).
3. Taps DIRECTIONS.
4. App builds a maps URL:
   - If `lat` and `lng` are finite numbers → directions/search to those coordinates.
   - Else if `address` is non-empty → maps query for that address.
   - Else → alert: no location available (en/es); do not crash.
5. `Linking.openURL` (or `Linking.canOpenURL` then open). If open fails → alert with retry guidance.
6. User returns to Cadenza via app switcher; job detail state unchanged.

### Dónde vive en la navegación (AC-UX-2)

- Existing job detail customer card only (`job/[id].tsx`).
- **No** new tab; **no** admin menu item.

### Text wireframe (AC-UX-3)

```
| < Customer name                       |
| Gate: ****                            |
| 123 Example St                        |
| Status: pending                       |
| [ DIRECTIONS ]   ← Pressable          |
```

### Empty / loading / error / offline / permission (AC-UX-4, AC-UX-5)

| State | What the tech sees |
|-------|--------------------|
| **Has lat/lng** | Opens maps to coordinates (preferred) |
| **Address only** | Opens maps search for address |
| **No lat/lng and empty address** | Alert: location unavailable; DIRECTIONS stays visible but explains why |
| **Linking fails / no maps app** | Alert with en/es error; stay on job detail |
| **Offline** | OS maps app may still open with cached data or show its own offline error — Cadenza still attempted open |
| **Permission** | No new Cadenza permission; maps apps use their own location permission |

### Copy (en / es)

| Key | English | Español |
|-----|---------|---------|
| `jobDetail.directions` (existing) | DIRECTIONS | CÓMO LLEGAR |
| `jobDetail.directionsUnavailable` (new) | No address or map location is available for this stop. | No hay dirección ni ubicación de mapa para esta parada. |
| `jobDetail.directionsOpenFailed` (new) | Could not open Maps. Check that a maps app is installed. | No se pudo abrir Mapas. Comprueba que haya una app de mapas instalada. |

(Confirm exact existing Spanish for `directions` in `lib/i18n/messages/es.ts` at implement time; do not invent customer-facing brand names.)

## Requirements

1. Replace the non-interactive `View` with a `Pressable` (or equivalent) wired to open maps.
2. URL strategy (recommended — ADR-001):
   - **iOS:** `http://maps.apple.com/?daddr=<lat>,<lng>` or `?daddr=<urlencoded address>`; fallback `https://maps.apple.com/...`.
   - **Android:** `geo:0,0?q=<lat>,<lng>(label)` or `geo:0,0?q=<urlencoded address>`; fallback Google Maps HTTPS.
   - **Web (Expo web):** `https://www.google.com/maps/dir/?api=1&destination=...`.
3. If using `Linking.canOpenURL` with custom schemes (`maps:`, `comgooglemaps://`), add `LSApplicationQueriesSchemes` under `technician-app/app.json` → `ios.infoPlist`. Prefer HTTPS / `maps.apple.com` / `geo:` patterns that avoid canOpenURL where possible (ADR-001).
4. Add `testID="job-directions"` and accessibility label from i18n.
5. No migration; no writes to property rows.
6. Update exploratory checklist §5 so DIRECTIONS is expected to open maps (not “known non-interactive”).

## Acceptance criteria

- [ ] **AC-UX-1:** Tap DIRECTIONS opens an external maps/navigation experience when location or address exists.
- [ ] **AC-UX-2:** Control remains on job detail only; no new nav item.
- [ ] **AC-UX-3:** Control looks tappable (Pressable); wireframe placement unchanged.
- [ ] **AC-UX-4:** Missing coords/address and open failures show alerts; no crash.
- [ ] **AC-UX-5:** New error strings en/es.
- [ ] **AC-1:** With finite `lat`/`lng`, tap opens maps targeting those coordinates.
- [ ] **AC-2:** With address only, tap opens maps query for that address.
- [ ] **AC-3:** With neither, alert `directionsUnavailable`; no `openURL` with empty query.
- [ ] **AC-4:** `testID="job-directions"` present for Maestro / checklist.
- [ ] **AC-5:** iOS query schemes added **only if** required by chosen URL approach; documented in plan.
- [ ] **AC-6:** `docs/qa/app-tecnico.md` §5 updated; no migration.

## Open questions (each with recommendation)

1. **Apple Maps vs Google Maps vs system chooser?**  
   **Recommendation:** Platform defaults (Apple Maps URL on iOS, `geo:` / Google HTTPS on Android). Do not force Google on iOS.

2. **Driving directions vs pin drop?**  
   **Recommendation:** Prefer **directions** (`daddr` / `destination`) when coords exist; search query when address-only.

3. **`LSApplicationQueriesSchemes`?**  
   **Recommendation:** Prefer URL forms that work with `openURL` without `canOpenURL`. Add schemes only if implementation uses `canOpenURL` for `maps:` / `comgooglemaps`.

4. **Hide DIRECTIONS when no address/coords?**  
   **Recommendation:** Keep visible; on tap show unavailable alert (teaches data quality). Alternative (hide) is fine if Gabriel prefers cleaner UI — default keep visible.

## Migration

**None.**
