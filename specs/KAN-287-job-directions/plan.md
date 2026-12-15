# KAN-287 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-287 |
| **Status** | Draft |

## Approach

1. **Docs first.** Gabriel approves `spec.md` before app code.
2. In `technician-app/app/(app)/job/[id].tsx`, replace the DIRECTIONS `View` (~L1063–1065) with `Pressable` calling a small helper (colocate in file or `lib/openJobDirections.ts`).
3. Helper inputs: `lat`, `lng`, `address`, `Platform.OS`. Output: URL string or `null` (unavailable).
4. Call `Linking.openURL(url)`; catch failures → `showAppAlert` with i18n.
5. Add `testID="job-directions"`.
6. Unit-test URL builder (coords / address / neither) without opening the OS.
7. Update `docs/qa/app-tecnico.md` §5. Optional Maestro assertVisible `job-directions` (opening external maps is best effort on Simulator).

## Grounding (code)

| Path | Role |
|------|------|
| `technician-app/app/(app)/job/[id].tsx` ~L1063 | Non-pressable DIRECTIONS |
| Same file ~L505 | Loads `address`, `lat`, `lng` |
| `technician-app/lib/i18n/messages/en.ts` | `jobDetail.directions: 'DIRECTIONS'` |
| `technician-app/app.json` | iOS `infoPlist` — add `LSApplicationQueriesSchemes` only if needed |
| `technician-app/components/ExternalLink.tsx` | Existing `Linking.openURL` pattern |

## iOS `LSApplicationQueriesSchemes` (conditional)

**Only if** the implementation uses `Linking.canOpenURL` with non-https schemes. Proposed plist entries then:

```json
"LSApplicationQueriesSchemes": ["maps", "comgooglemaps"]
```

under `expo.ios.infoPlist` in `app.json`. HTTPS `maps.apple.com` / Google Maps HTTPS typically need **no** schemes list for `openURL`.

**Recommendation:** implement with https / `maps.apple.com` / `geo:` and **skip** plist unless `canOpenURL` is required.

## Migration

**None.** No SQL. No RLS changes.

## Rollback

Revert the technician-app PR. DIRECTIONS returns to non-interactive (undesirable but safe).

## Cost

**Migration:** none. **Monthly cost:** $0.

## Test mapping

| AC | Test |
|----|------|
| AC-1, AC-2, AC-3 | Unit tests on URL helper |
| AC-4 | Component / Maestro assert `job-directions` |
| AC-5 | Code review of `app.json` |
| AC-6 | Checklist doc update in same PR |
| AC-UX-* | Manual tap on Simulator + device; screenshots optional |
