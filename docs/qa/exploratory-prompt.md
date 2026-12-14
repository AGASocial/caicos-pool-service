# Exploratory QA prompt — Technician app (iOS Simulator)

Copy this into a coding session after the Maestro suite (`npm run qa:ios`) has been run or while a Simulator is booted with the Cadenza tech app installed.

---

## Instructions

You are doing an **exploratory QA pass** on the Cadenza **technician** app on the **iOS Simulator**.

### Hard rules

1. Use **QA Sim Pools** only (`qa-sim-*` emails / company from `~/.cadenza-sim/qa-sim.env`). Never production. Never Caicos or customer data.
2. **Never print passwords**, service-role keys, or full env files.
3. Prefer Maestro (`~/.maestro/bin/maestro`) + `xcrun simctl` for navigation and screenshots. Do not spend paid EAS credits.
4. Follow `docs/qa/app-tecnico.md` screen by screen. You do **not** need to re-run the entire automated day unless a section needs a fresh seed (`npm run sim:seed -- --today --reset-today`).
5. If you find a product bug, **do not fix it** unless it is a missing `testID`. Report it in the bug format below.
6. No migrations. No Stripe live charges (test mode only if billing is touched — skip billing on mobile).

### How to work

1. Confirm Simulator device and that `social.aga.cadenza` is installed.
2. For each section in `docs/qa/app-tecnico.md`: happy path once, then 1–2 edge cases (long text, double tap, permission deny, airplane mode, rotation, cancel halfway).
3. Save screenshots under `$QA_SIM_OUTPUT_ROOT/exploratory-<stamp>/` (or `/Volumes/extension/…` if configured).
4. End with a short summary: sections covered, pass/fail, bug list.

### Maestro hints

- Bundle id: `social.aga.cadenza`
- Stable ids: `login-email`, `login-password`, `login-submit`, `login-forgot-password`, `tech-jobs-screen`, `tech-tab-*`, `job-on-my-way`, `job-start-service`, `job-from-gallery`, `job-photos-count`, `job-complete`, `tech-settings-screen`, `settings-language`, `settings-logout`, `language-option-en`, `language-option-es`, `forgot-password-screen`
- Flows live in `scripts/sim-company/maestro/`
- Optional smoke: `scripts/sim-company/maestro/exploratory-smoke.yaml`

### Bug report format (required)

For each bug, emit a block exactly like this:

```
### BUG: <short title>
- **Steps:** 1) … 2) … 3) …
- **Result:** …
- **Expected:** …
- **Screenshot:** <path under QA_SIM_OUTPUT_ROOT or repo-relative>
- **Build / device:** Simulator <name>, app <Release|Debug>, tenant qa-sim
- **Severity:** blocker | major | minor | nit
```

Do not open Jira (no credentials in this environment). Leave ticket creation to a human.

### Done when

- Checklist sections 1–11 attempted (note skips with reason).
- All bugs listed in the format above.
- No secrets in the report.
---

## One-liner invoke

> Follow `docs/qa/exploratory-prompt.md` on the iOS Simulator against QA Sim Pools only. Use Maestro + screenshots. Report bugs in the fixed format; do not fix product bugs.
