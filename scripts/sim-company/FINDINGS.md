# QA Sim — findings (read-only; no app changes)

Possible bugs / automation gaps noticed while building the toolkit. **Do not patch app code from this toolkit** — record here instead.

## Blockers for “perfect” Maestro without app changes

1. **No “close the day” action**  
   Technician app has no end-of-day screen or button (grep empty under `technician-app/`). Spec narrative in `docs/specs/FEATURE-TECHNICIAN-APP.md` mentions end-of-day completion counts, but UI only shows Jobs tab progress.  
   **Mitigation:** `04-close-day.yaml` asserts `5 of 5 jobs completed` + Completed badges.

2. **Shared job-card testID**  
   `technician-app/app/(app)/(tabs)/index.tsx` — every card uses `testID="tech-job-card"` (no per-job id). Flows must tap by visible **Start Service** / customer name text.

3. **Missing testIDs on visit form controls**  
   Issue chips, visit extras, equipment toggles, follow-up switch, overflow menu (**Can't service** / **Put visit on hold**), and the entire can't-service screen lack testIDs (`job/[id].tsx`, `cant-service.tsx`, `lib/visitForm.ts`).  
   **Would help:** `job-extra-filter-serviced`, `job-issue-none`, `cant-service-reason-*`, `cant-service-close`, tab bar `tech-tab-jobs`.

4. **Timezone mismatch risk**  
   Mobile “today” = **device local** calendar date. The seed now defaults to the Mac's timezone (`QA_SIM_TZ` overrides), so Simulator and seed agree. Admin live board / some e2e use `America/Chicago`.

5. **`en_route` list labeling**  
   List footer maps unknown statuses via `jobStatusDisplay` default → label **Pending** while DB status can be `en_route` (`technician-app` job status helpers). Overdue query omits `en_route`. Confusing for office/tech parity, not a Maestro blocker if we reset to `pending`.

## UX / product oddities

6. **DIRECTIONS is non-interactive**  
   `technician-app/app/(app)/job/[id].tsx` ~L1063 — rendered as a non-pressable `View` (cosmetic only).

7. **Complete requires ≥1 photo**  
   Enforced in `job/[id].tsx` (~L856–860). Automation must use gallery (or camera); runner preloads `simctl addmedia`.

8. **Voice notes on Simulator**  
   Hold-to-record + mic permission is unreliable in Simulator; flow treats voice as optional (`voice-note-recorder` / `voice-note-hold`).

9. **Face ID prompt after login**  
   Optional Enable sheet after password login (`login.tsx`) has no dedicated “Not Now” testID — Maestro dismisses by optional text.

10. **Stale Maestro docs**  
    `docs/QA.md` example still shows `appId: com.cadenza.technician` and outdated copy (“Today's Jobs”, “Sign in”, “Complete”). Real bundle id is `social.aga.cadenza`; strings are **SIGN IN**, **Today's schedule**, **Complete & Save Report**.

11. **Fake Stripe subscription vs real Checkout**  
    Seed inserts `provider_subscription_id: sub_qa_sim_pools`. `POST /api/billing/checkout` refuses a second paid sub. Real card tests need that row removed/cancelled first (documented in `BILLING.md`).

12. **Checklist is app-hardcoded, not DB**  
    No property/company checklist table drives the visit form (`lib/visitForm.ts`). Seed cannot configure checklist items; only property notes/equipment_notes.

## Email / cleanup collision check

- `qa-sim-owner@`, `qa-sim-tech1@`, `qa-sim-tech2@` do **not** match `^qa-billing-[a-z0-9-]+@cadenzaops\.com$` (`billing-qa-cleanup.ts`).  
- Company **QA Sim Pools** does not start with `QA Billing `.  
- `qa-seed-cleanup.ts` only deletes within QA company `45173a02-…` and emails `qa-tech2/3@…`.  
→ Emails kept as specified; no adjustment required.

## Jira (epic KAN-28)

- KAN-274 — `en_route` shown as Pending / not actionable / omitted from overdue
- KAN-275 — DIRECTIONS button does nothing
- KAN-276 — no "close the day" action
- KAN-277 — Xcode 27 simulator build (RNCAsyncStorage 13.4 target), unsigned build breaks secure-store, stale `docs/QA.md` appId
