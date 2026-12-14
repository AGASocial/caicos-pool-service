# Live camera on Simulator (KAN-68 / ADR-008)

## Gate path (required)

On Simulator the **release gate** uses **gallery photos** (`job-from-gallery`) plus an assertion that at least one photo thumb is present (`job-photos-count` / `job-photo-thumb`).

The technician app burns the timestamp/address overlay via `PhotoWithOverlay` on the **camera** path only. Gallery picks are attached without re-stamping (existing product behavior). Pre-stamped marketing assets under `scripts/sim-company/assets/` can be used for visual stamp demos.

## Best effort (does not fail the gate)

1. Ensure Simulator has camera privacy granted (`simctl privacy … grant camera`).
2. On an in-progress visit, tap `job-take-photo`.
3. If the system camera UI appears, capture once; if `job-photo-overlay-pending` / `photo-with-overlay` appears briefly, note it.
4. If the Simulator camera is unavailable, blank, or hangs — **stop and continue**. Document the outcome in the run summary; do not mark the suite failed for this alone.

## Limits observed

| Environment | Live camera | Overlay burn-in |
|-------------|-------------|-----------------|
| iOS Simulator | Often unavailable / black / flaky | Only if capture returns an asset |
| Physical device | Works with permission | Timestamp always; address when location granted |

## Related

- PO ADR-008 in `specs/KAN-68-maestro-eas-native/decisions.md`
- Overlay implementation: `technician-app/lib/photoOverlay.ts`, `components/PhotoWithOverlay.tsx`
