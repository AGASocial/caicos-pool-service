# KAN-68 — QA: Native Maestro tests (camera, photo stamp, GPS) before App Store releases

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-68 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-65](https://agasocial.atlassian.net/browse/KAN-65) Expo web E2E (cannot cover camera/GPS); `scripts/sim-company` Maestro toolkit |
| **Status** | Approved by Gabriel 14 Dec 2026 — implementing |
| **PR** | _(docs-only on this branch)_ |

> **PO review (Cadenza), 2026-12-10:** questions 1–5 answered by the PO (see *Preguntas* below and `decisions.md` ADR-005..009). Gabriel still approves `spec.md` before code.
>
> Privacy: no customer data. Use QA / sim fixtures only (`qa-sim-*@…` tenant, per PO question 1).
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

1. Seed the **`qa-sim-*` tenant** for today (idempotent).
2. Install Release/preview build on the **Simulator** (the official gate; no paid EAS).
3. Maestro: login as tech → see today’s jobs → grant/deny location & camera as scripted → mark en route / start → attach **gallery photos** (Simulator library) → assert the **overlay** is shown (date/time; location when GPS granted) → upload to report (`cadenza_report_photos` / `report-photos`) → complete/skip as covered. **Live camera capture is best effort** and its result/limits are documented.
4. Artifacts: screenshots + video from the local Maestro run (local only; never in CI).
5. Only then: a person runs `eas submit` / App Store Connect. A **local wrapper blocks `eas submit` if the last Maestro run failed**; it never submits for them.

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

### ¿Lo cubre el panel de operaciones?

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

- Maestro flows covering: **gallery photos on Simulator + overlay count/assertion** (PO, question 5), live camera as **best effort** (documented), GPS permission + simulated location + en_route/arrival as product supports.
- Documented **release gate**: do not submit to App Store/TestFlight until the local Mac + Simulator suite is green. Official gate = **checklist + a local wrapper that blocks `eas submit` if the last Maestro run failed**; a person still does the submit (PO, questions 3–4).
- Tenant: **`qa-sim-*`** sim-company tenant (question 1).
- Artifacts (screenshots/video) retained in EAS or local output path (prefer `/Volumes/extension` for large local dumps — disk pressure).
- Use a dedicated test tech user (see questions); never customer data.

### Non-goals

- Replacing Playwright web E2E (KAN-65).
- New product features for stamp/GPS (test existing).
- Admin menu items; migrations.
- **Paid EAS / Maestro cloud / device farm** (PO: no paid EAS; the official gate is the Mac + Simulator).
- An EAS Workflow that runs Maestro.
- Automatic App Store submit; the wrapper only **blocks**, a person submits.
- Running Maestro in CI.
- Using the shared `qa-tech@` QA company for Maestro.

## Requirements

1. Baseline: extend or add Maestro flows under repo (prefer `scripts/sim-company/maestro/` or `technician-app/maestro/` — decide in ADR) with stable `testID`s where missing.
2. **Photos (PO, question 5):** on Simulator, **gallery photos plus the overlay count** are the accepted path. **Live camera is best effort**: attempt it, and document what Simulator/device can and cannot do. Failing to drive the live camera does not fail the gate; failing the gallery + overlay path does.
3. **Stamp:** after attaching a gallery photo, assert the overlay renders (`PhotoWithOverlay`), including the overlay **count**, and the timestamp text; assert the location line when permission is granted + simulated coords are set.
4. **GPS:** handle system permission sheet; set simulated location; exercise en_route / on-site behavior the app already exposes.
5. **Storage:** photo lands in `cadenza_report_photos` + `report-photos` for the test company only; cleanup via existing QA/sim cleanup.
6. **No paid EAS (PO, question 3):** no EAS Workflow, no device cloud. The official gate is the **Mac + Simulator**.
7. **Release policy:** README / `docs/QA.md` — a release **checklist** plus “No ASC submit without Maestro green.” A **local wrapper** refuses to run `eas submit` when the last Maestro run (e.g. JUnit/exit status) failed or is missing; it does not submit on its own. A person still does the submit (question 4).
8. Secrets: passwords only in local env — never repo.
9. **Tenant (question 1):** Maestro uses the `qa-sim-*` sim-company tenant, never the shared QA company and never customer data.

## Acceptance criteria

- **AC-1:** Maestro suite runs on Simulator logging in as the `qa-sim-*` tech user and completing a job with at least one **gallery** photo attached to the report.
- **AC-2:** On the gallery path, the overlay is asserted: date/time (and the overlay count); when location is granted, the stamp includes the location/address line from overlay logic. **Live camera capture is best effort**: its outcome and limits are documented, and it does not fail the gate.
- **AC-3:** GPS permission path is exercised; simulated location is used; en_route (or equivalent) is asserted.
- **AC-4:** The Mac + Simulator Maestro suite is a documented **required gate** before App Store / TestFlight submit: a release checklist linked from release docs **and** a local wrapper that blocks `eas submit` if the last Maestro run failed. A person still performs the submit.
- **AC-5:** Screenshots/video available as local Maestro artifacts (large local files on `/Volumes/extension`, not the almost-full internal disk).
- **AC-6:** No customer data; no new admin menu; no migration; **$0**: no paid EAS, no EAS Workflow.
- **AC-7:** Maestro targets the `qa-sim-*` tenant only; the shared `qa-tech@` QA company is not used.
- **AC-8:** The wrapper exits non-zero (blocks) when the last Maestro run failed or its result is missing, and exits zero to let the person proceed only when it passed; it never submits by itself.
- **AC-UX-1…5:** As above (mostly N/A).

## Data model & API

- **No migration.** Uses existing jobs, reports, photos, storage bucket.

## Costs

- Local Maestro CLI + Simulator: **$0**.
- EAS Maestro / device cloud: **not used** (PO, question 3). Total: **$0**.

## Edge cases

- Simulator camera often limited → gallery photos + overlay is the accepted path; live camera is best effort and documented.
- Parallel CI Playwright using shared QA company vs Maestro — Maestro uses the sim tenant to avoid collisions.
- Wrapper with no previous Maestro result → treated as failed (blocks).
- Permission sheets differ by iOS version.
- Stamp without geocode still shows timestamp (existing code) — assert that minimum.

## Preguntas — respondidas por el PO

> Answered by **PO (Cadenza), 2026-12-10**. Recorded as ADR-005..009 in `decisions.md`. None stays open for Gabriel; he still approves `spec.md` before code.

1. **Which tenant for Maestro — shared `qa-tech@cadenzaops.com` or sim-company `qa-sim-*`?** — **Answered.**
   **PO answer:** `qa-sim-*` tenant. (AC-7)

2. **Is Simulator-only acceptable for the release gate, or is a physical device required?** — **Answered.**
   **PO answer:** Simulator first ($0).

3. **Paid EAS Maestro / device cloud now?** — **Answered.**
   **PO answer:** No paid EAS. The official gate is the Mac plus Simulator. (AC-4, AC-6)

4. **Block `eas submit` in CI/script if Maestro failed, or checklist-only?** — **Answered.**
   **PO answer:** A checklist plus a local wrapper that blocks `eas submit` if the last Maestro run failed. A person still does the submit. (AC-4, AC-8)

5. **Camera AC: live capture required vs library + overlay still counts for stamp?** — **Answered.**
   **PO answer:** On Simulator, gallery photos plus the overlay count. Live camera is best effort and documented. (AC-1, AC-2)

## AC → test traceability

| AC | Test / check |
|----|----------------|
| AC-1 | Maestro flow (gallery photo) + DB/storage check for sim photo row |
| AC-2 | Visible overlay text + count assertion on gallery path; live camera outcome documented |
| AC-3 | Maestro GPS permission + status assertion |
| AC-4 | `docs/QA.md` + release README checklist + local submit wrapper |
| AC-5 | Local artifacts path (`/Volumes/extension/…`) |
| AC-6 | Review (no EAS Workflow / paid service added) |
| AC-7 | Maestro env/config points at `qa-sim-*` only |
| AC-8 | Wrapper test: failed / missing last run → non-zero; passed → zero; never calls submit itself |
| AC-UX-1…5 | N/A / permission states |

## As built

- **What shipped:** Full local Maestro suite (`npm run qa:ios`) for the technician app on iOS Simulator (QA Sim Pools / `qa-sim-*` only): login → tabs → visits with gallery photos + photo count → day complete → settings/language → logout → forgot password; JUnit + screenshots; last-run marker; `check-maestro-gate.sh` blocks `eas submit` via `publish-technician-app.sh`. Exploratory checklist + prompt under `docs/qa/`. Stable `testID`s only in the app. Live camera documented as best effort (`maestro/LIVE-CAMERA.md`). No paid EAS / no CI Maestro / no migration.
- **PR:** https://github.com/AGASocial/caicos-pool-service/pull/128 (squash → develop `b1fe62d`); release merge commit main `94ce2f8`
- **Jira:** https://agasocial.atlassian.net/browse/KAN-68
- **Notes / deltas from this spec:** Gallery path asserts `job-photos-count` (product still stamps overlay on camera only). Default Simulator device `iPhone 17 Pro Max`. Suite command defaults to `--no-video`. Exploratory prompt file is `docs/qa/exploratory-prompt.md`.
