# KAN-287 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-287

ADR-style entries. **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Platform maps URLs via Linking; Pressable on existing control

**Status:** Proposed

### Context

DIRECTIONS is a non-interactive `View` (`job/[id].tsx` ~L1063). Property `lat`/`lng`/`address` are already loaded. Options: in-app Mapbox navigation, always Google, or OS maps via `Linking`.

### Options

1. Embed Mapbox directions in-app (KAN-162 adjacent) — larger scope.
2. Always open Google Maps HTTPS on all platforms.
3. Platform-native URLs (Apple Maps on iOS, `geo:` / Google on Android) with HTTPS fallbacks; `Linking.openURL`.

### Decision

**(3)** Wire the existing label as `Pressable` + URL helper. Prefer coordinates when present, else address. No migration. No new screens.

### Consequences

- Positive: Small fix; matches user expectation of DIRECTIONS; uses data already on screen.
- Negative: Simulator may not have a full Maps experience — treat open as best effort in Maestro; unit-test the URL builder.
- Follow-up: In-app navigation remains KAN-162 / map tickets if product wants it later.

---

## ADR-002: Prefer openURL without canOpenURL / schemes list

**Status:** Proposed

### Context

iOS requires `LSApplicationQueriesSchemes` for `canOpenURL` on custom schemes.

### Decision

Prefer URL schemes/hosts that work with direct `Linking.openURL` (Apple Maps HTTP(S), `geo:`, Google Maps HTTPS). Add `LSApplicationQueriesSchemes` only if a future revision needs `canOpenURL`.

### Consequences

- Positive: Smaller `app.json` change surface for App Store review questions.
- Negative: Cannot probe “is Google Maps installed?” without schemes — acceptable for v1.
