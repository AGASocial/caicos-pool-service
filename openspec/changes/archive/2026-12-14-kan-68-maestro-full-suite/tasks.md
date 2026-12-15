# Tasks: KAN-68 Maestro full suite

## 1. Planning

- [x] 1.1 Bring `specs/KAN-68-maestro-eas-native/` (approved 14 Dec 2026)
- [x] 1.2 OpenSpec change `kan-68-maestro-full-suite` (proposal, design, specs, tasks)

## 2. App testIDs (no behavior change)

- [x] 2.1 Auth: forgot-password email/submit/success/back; login forgot link
- [x] 2.2 Tabs: `tech-tab-jobs|calendar|properties|settings`
- [x] 2.3 Settings: screen, language row, logout; language options en/es
- [x] 2.4 Job photos: `job-photos-count`, thumb testIDs; optional overlay-pending meta
- [x] 2.5 Empty/loading: jobs empty and loading markers where missing

## 3. Maestro suite

- [x] 3.1 Keep/extend 01–04; assert gallery photo count; en_route when available
- [x] 3.2 Add flows: forgot-password, settings/language/logout, calendar/properties smoke
- [x] 3.3 Update `suite.yaml`; document live-camera best effort
- [x] 3.4 `technician-day.sh`: `--no-video`, default device that exists, write last-run marker
- [x] 3.5 `npm run qa:ios` entrypoint

## 4. Release gate

- [x] 4.1 Local wrapper blocks `eas submit` if last Maestro failed/missing
- [x] 4.2 Hook check into `publish-technician-app.sh` before submit
- [x] 4.3 No EAS Workflow / no CI Maestro

## 5. Docs

- [x] 5.1 `docs/qa/app-tecnico.md` exploratory checklist
- [x] 5.2 `docs/qa/exploratory-prompt.md`
- [x] 5.3 Update `docs/QA.md` (both layers); live-camera notes
- [x] 5.4 Point artifacts at `QA_SIM_OUTPUT_ROOT` / `/Volumes/extension`

## 6. Verify & ship

- [x] 6.1 Rebuild Release simulator `.app` if testIDs require it
- [x] 6.2 Run full suite on Simulator (QA Sim Pools only); exploratory pass
- [x] 6.3 List product bugs in bug format (do not fix unless trivial testIDs)
- [ ] 6.4 PR → develop; after merge: As built + openspec archive; release develop→main; smoke
