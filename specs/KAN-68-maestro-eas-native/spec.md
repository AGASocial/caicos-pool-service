# KAN-68 — QA: Native Maestro tests (camera, photo stamp, GPS) before App Store releases

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-68 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) Expo web E2E (cannot cover camera/GPS); `scripts/sim-company` Maestro toolkit |
| **Status** | Proposed |
| **PR** | _(docs-only on this branch)_ |

> Privacy: no customer data. Use QA / sim fixtures only (`qa-tech@…` or `qa-sim-*@…` — see questions).
>
> No secrets in this file. Prefer **$0** (local Simulator + free Maestro CLI) before paid EAS device clouds.

**Docs-only on this branch.** No app feature work unless flows prove a product bug.

## What exists today (inventory, `origin/develop`)

| Piece | Today | Gap |
|-------|-------|-----|
| **Local Maestro** | `scripts/sim-company/maestro/` suite: login → today route → complete visits (library photos) → close day; `technician-day.sh` records video/screenshots under a local output root | Not an **App Store / TestFlight release gate**; not on EAS Workflow yet |
| **Tenant** | Sim company toolkit (separate company id; refuses shared QA / demo) | Jira text says `qa-tech@cadenzaops.com` — conflicts with CI-shared QA company unless carefully sequenced |
| **Photo stamp** | `technician-app/lib/photoOverlay.ts` + `PhotoWithOverlay` (timestamp + reverse-geocoded address when location granted) | Maestro marketing flow uses pre-stamped library assets; **camera capture + live stamp** not fully asserted as release gate |
| **GPS** | App uses location for overlay / job distance; sim flows dismiss permissions | Need explicit: permission prompts, simulated location, en_route / arrived (as product supports) |
| **EAS** | `technician-app/eas.json` build/submit profiles; no Maestro EAS Workflow | Jira wants Maestro via EAS before App Store |
| **Expo web E2E** | Playwright covers web tech flows | Cannot replace native camera/GPS |

## Análisis UX previo

N/A for admin-portal UI. Native technician flows already exist; this ticket **tests** them, does not redesign them. **No new admin menu items.**

### Usuario y momento

QA / release engineer before TestFlight or App Store submit. Under test: **technician** in the field app (Simulator or device).

### Job story

When I am about to ship an iOS build, I want Maestro to prove camera, photo stamp, and GPS paths that Expo web cannot, so native regressions do not reach App Store review.

### Flujo (proposed release gate)

1. Seed QA-or-sim tenant for today (idempotent).
2. Install Release/preview build on Simulator (or EAS-provided device).
3. Maestro: login as tech → see today’s jobs → grant/deny location & camera as scripted → mark en route / start → capture **camera** before/after (or document Simulator camera limits) → assert stamp visible (date/time; location when GPS granted) → upload to report (`cadenza_report_photos` / `report-photos`) → complete/skip as covered.
4. Artifacts: screenshots + video in Maestro/EAS output.
5. Only then: `eas submit` / App Store Connect (human still clicks submit).

### Dónde vive en la navegación

- Technician app existing screens only (login, today’s jobs, job detail, camera/library, permissions system sheets).
- **No admin-portal menu item.**

### Wireframe (texto)

N/A new UI. Flow checklist:

```
Login → Today → Job
  → [Allow Location?] [Allow Camera?]
  → En route / Start
  → Camera capture → stamped preview (time ± place)
  → Save report → photo in storage
  → Complete
```

### Estados: vacío / carga / error

| State | What the tech (and test) sees |
|-------|-------------------------------|
| **Empty** | No jobs today → seed must fix; suite fails. |
| **Loading** | Existing spinners; Maestro waits on testIDs. |
| **Permission denied** | App copy for camera/location; suite has a branch or explicit fail. |
| **Error** upload | Existing error banner; suite asserts visible failure, no silent pass. |

### Copy (en / es)

No new product copy. Existing i18n keys for camera/location permissions remain source of truth.

### ¿Lo puede hacer el agente de operaciones?

No.

### Criterios UX

- **AC-UX-1:** N/A new UI — no admin menu item; uses existing tech screens.
- **AC-UX-2:** Permission denied / upload error states asserted or explicitly out of scope in docs.
- **AC-UX-3:** N/A web breakpoints (native phone viewport only).
- **AC-UX-4:** N/A WCAG web; VoiceOver not in this ticket.
- **AC-UX-5:** N/A new copy.

## Problem

Expo web Playwright cannot validate camera, on-image stamp, or real GPS permission behavior. Local Maestro/sim-company already drives a technician day on Simulator, but it is **not** wired as a mandatory pre-submit gate on EAS, and camera/GPS stamp assertions are incomplete vs Jira.

## Scope

### In scope

- Maestro flows covering: camera (as far as Simulator/device allows), photo stamp verification, GPS permission + simulated location + en_route/arrival as product supports.
- Documented **release gate**: do not submit to App Store/TestFlight until suite green (EAS Workflow and/or checklist + local Maestro).
- Artifacts (screenshots/video) retained in EAS or local output path (prefer `/Volumes/extension` for large local dumps — disk pressure).
- Use a dedicated test tech user (see questions); never customer data.

### Non-goals

- Replacing Playwright web E2E (KAN-65).
- New product features for stamp/GPS (test existing).
- Admin menu items; migrations.
- Paying for device farm if local Simulator meets Gabriel’s bar (prefer $0).
- Automatic App Store submit without human approval.

## Requirements

1. Baseline: extend or add Maestro flows under repo (prefer `scripts/sim-company/maestro/` or `technician-app/maestro/` — decide in ADR) with stable `testID`s where missing.
2. **Camera:** attempt real camera UI on Simulator/device; if Simulator cannot capture, document limitation and use device profile / pre-seeded simctl media only for library path — but Jira camera path must be attempted on at least one configuration Gabriel accepts.
3. **Stamp:** after capture (or library+overlay path), assert timestamp text on overlay; assert location line when permission granted + simulated coords set.
4. **GPS:** handle system permission sheet; set simulated location; exercise en_route / on-site behavior the app already exposes.
5. **Storage:** photo lands in `cadenza_report_photos` + `report-photos` for the test company only; cleanup via existing QA/sim cleanup.
6. **EAS:** add an EAS Workflow (or documented `eas` job) that runs Maestro on a simulator build **if free tier allows**; otherwise document local Mac gate as official until Gabriel approves paid minutes.
7. **Release policy:** README / `docs/QA.md` — “No ASC submit without Maestro green.”
8. Secrets: passwords only in local env / EAS secrets — never repo.

## Acceptance criteria

- **AC-1:** Maestro suite runs on Simulator (and/or EAS) logging in as the approved QA tech user and completing a job with at least one photo attached to the report.
- **AC-2:** Photo stamp shows date/time; when location is granted, stamp includes location/address line from overlay logic.
- **AC-3:** GPS permission path is exercised; simulated location is used; en_route (or equivalent) is asserted.
- **AC-4:** Suite is a documented **required gate** before App Store / TestFlight submit (EAS Workflow block and/or human checklist linked from release docs).
- **AC-5:** Screenshots/video available as Maestro/EAS artifacts (large local files on `/Volumes/extension`, not the almost-full internal disk).
- **AC-6:** No customer data; no new admin menu; no migration; prefer $0 path.
- **AC-UX-1…5:** As above (mostly N/A).

## Data model & API

- **No migration.** Uses existing jobs, reports, photos, storage bucket.

## Costs

- Local Maestro CLI + Simulator: **$0**.
- EAS Maestro / device cloud: may be paid — **ask before enabling** (question 3). Default recommendation: local gate first.

## Edge cases

- Simulator camera often limited → device build or documented fallback.
- Parallel CI Playwright using shared QA company vs Maestro — prefer sim tenant to avoid collisions.
- Permission sheets differ by iOS version.
- Stamp without geocode still shows timestamp (existing code) — assert that minimum.

## Preguntas para Gabriel

1. **Which tenant for Maestro — shared `qa-tech@cadenzaops.com` or sim-company `qa-sim-*`?**
   **Recommendation:** Keep **sim-company** for Maestro (already isolated; won’t fight Playwright CI). Update Jira mentally; do not point Maestro at customer data.

2. **Is Simulator-only acceptable for the release gate, or is a physical device required?**
   **Recommendation:** **Simulator-first** for $0; require device only for the camera capture AC if Simulator cannot open camera reliably.

3. **Paid EAS Maestro / device cloud now?**
   **Recommendation:** **No until needed.** Document local Mac + Maestro as the official gate; add EAS Workflow when you approve spend.

4. **Block `eas submit` in CI/script if Maestro failed, or checklist-only?**
   **Recommendation:** Checklist + wrapper script that refuses submit if last Maestro JUnit failed; full EAS block later.

5. **Camera AC: live capture required vs library + overlay still counts for stamp?**
   **Recommendation:** Live camera on at least one profile; library path remains for smoke speed. Stamp AC applies to whichever path produces `PhotoWithOverlay`.

## AC → test traceability

| AC | Test / check |
|----|----------------|
| AC-1 | Maestro flow + DB/storage check for QA/sim photo row |
| AC-2 | Screenshot assert / OCR-or-visible overlay text |
| AC-3 | Maestro GPS permission + status assertion |
| AC-4 | `docs/QA.md` + release README + optional submit wrapper |
| AC-5 | Artifacts path (EAS or `/Volumes/extension/…`) |
| AC-6 | Review |
| AC-UX-1…5 | N/A / permission states |

## As built

<!-- Fill on close. -->

- **What shipped:** …
- **PR:** …
- **Jira:** https://agasocial.atlassian.net/browse/KAN-68
- **Notes / deltas from this spec:** …
