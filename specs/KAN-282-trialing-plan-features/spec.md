# KAN-282 — Live Status Board gates out `trialing` Standard/Pro

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-282 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-64](https://agasocial.atlassian.net/browse/KAN-64) (Live Status Board); [KAN-272](https://agasocial.atlassian.net/browse/KAN-272) (trial = paid access); [KAN-147](https://agasocial.atlassian.net/browse/KAN-147) (Free read-only) |
| **Status** | Approved by Gabriel 14 Dec 2026 7:35 PM — implementing |
| **PR** | _(in progress)_ |

> Privacy: no customer data. Use "QA tenant". No secrets. No app code / migrations / DB in this branch.

## What exists today (inventory)

| Piece | Today | Gap |
|-------|-------|-----|
| **Board UI** | `LiveStatusBoard` on Hoy (`admin-portal/src/components/dashboard/LiveStatusBoard.tsx`) fetches `GET /api/billing/plan-features`. If `features.live_status_board` is false → upgrade copy **"Upgrade to Standard or Pro to access the live status board"** (e2e asserts this string in `e2e/live-status-board.spec.ts`). | Trialling Standard sees upgrade card. |
| **Plan-features API** | `admin-portal/src/app/api/billing/plan-features/route.ts` lines 31–34: | **Root cause** |
| | `if (subscription && subscription.status === 'active') { planId = subscription.planId; }` else keeps `planId = 'plan_free'`. | **`trialing` (and `past_due`) ignored → Free features.** |
| **Live board helper** | `getLiveStatusBoardAccess(planId, features)` — Free false; Standard/Pro true; explicit `features.live_status_board` wins. | Fine once `planId` is correct. |
| **Correct paid-effective helper** | `isPaidSubscriptionEffective` in `admin-portal/src/lib/billing/subscription-utils.ts` treats `active`, **`trialing`**, `past_due` as paid (not Free). | plan-features does **not** use it. |
| **Limits path** | `getUserPlanLimits` (`plan-limits.ts`) uses `subscription.planId` when not expired — **includes trialing** (no `status === 'active'` filter). | Contrast: limits OK, features gate broken. |
| **Seat / storage / archive** | `subscription/limits.ts`, `photo-archive.ts` use statuses `active, trialing, past_due`. | Already correct. |
| **Consumers of plan-features** | **Only** `LiveStatusBoard` (+ its tests) call `/api/billing/plan-features` today. | Fixing the API fixes the board; still audit any future callers. |

### Same-class bug checklist (status must include `trialing` for paid plan id)

| Location | Pattern | Verdict |
|----------|---------|---------|
| `api/billing/plan-features/route.ts` ~L32 | `status === 'active'` only → else Free | **BUG (this ticket)** |
| `billing.service.ts` `detachPaymentMethod` ~L532 | Blocks deleting default PM only if sub `status === 'active'` | **Same-class bug** — trialing/past_due paid sub would not block; fix in this ticket or tiny follow-up (use paid-effective statuses) |
| `plan-limits.ts` `getUserPlanLimits` | Uses `planId` if not expired | OK |
| `subscription-utils.ts` `isPaidSubscriptionEffective` | active/trialing/past_due | OK |
| `subscription/limits.ts` | `.in('status', ['active', 'trialing', 'past_due'])` | OK |
| `photo-archive.ts` `ACTIVE_SUB_STATUSES` | includes trialing | OK |
| `company-access.ts` / seat-management / `getUserSubscription` | paid-effective includes trialing | OK |
| `billing.service.ts` ~L197 | `status === 'active' && plan_free` for Free reactivation | OK (Free-specific) |
| Checkout duplicate-sub check | blocks non-free including trialing | OK |

**Rule for this product:** **trialing Standard = Standard** (same entitlements as active Standard). **trialing Pro = Pro.** `past_due` during dunning grace should keep paid plan features (align with KAN-148 / `isPaidSubscriptionEffective`). `paused` after trial without card stays **not** entitled to paid features (read-only / no live board) — do not treat `paused` like `trialing`.

## Problem

A QA tenant on Standard with Stripe/DB status `trialing` opens Hoy and sees the Free upgrade wall for Live Status Board, because `GET /api/billing/plan-features` only trusts `status === 'active'` when choosing `planId`.

## Scope

### In scope

- Fix plan-features entitlement status set to match paid-effective rule.
- Unit tests: trialing Standard/Pro → `live_status_board: true`; Free → false; paused paid → false (or Free features).
- Document sibling call sites (audit table above); only plan-features needs a code change unless a regression appears.
- Optional: LiveStatusBoard / e2e assertion for trialing (QA tenant).

### Non-goals

- Migrations; Stripe changes; changing which plans include `live_status_board`.
- Redesigning the upgrade card copy (keep existing string unless i18n key already differs).

## Análisis UX previo

### Usuario y momento

Owner/admin/operations on Hoy during a **paid trial**. They already paid $0 for 30 days of Standard/Pro and expect the board.

### Job story

When I am trialing Standard or Pro, I want the Live Status Board to work like the paid plan, so that I can run the morning board during the trial.

### Flujo

1. QA tenant trialing Standard opens `/dashboard`.
2. Board loads plan-features → `live_status_board: true`.
3. Jobs list / realtime behave as KAN-64 (no upgrade card).
4. Free plan still sees upgrade card.
5. Paused trial (no card) still does **not** get the paid board (existing access rules).

### Dónde vive en la navegación

- **No change.** Board stays on Hoy. **No new menu item.**

### Wireframe (texto)

No layout change. Remove incorrect upgrade state for trialing:

```
Hoy — Live Status Board          [routes ▾] [techs ▾]
  Technician A …
```

Not:

```
Upgrade to Standard or Pro to access the live status board
[ Upgrade now ]
```

### Estados

| State | Expected after fix |
|-------|--------------------|
| Free | Upgrade card (unchanged) |
| Standard/Pro **trialing** | Full board |
| Standard/Pro **active** | Full board |
| **past_due** (grace) | Full board (paid features) |
| **paused** | No paid board (treat as not entitled) |
| plan-features error | Existing error + Retry (KAN-64 AC) |

### Copy (en / es)

No new strings required. Existing upgrade copy remains for Free only.

### Criterios UX

- [ ] **AC-UX-1:** No new menu item; board stays on Hoy.
- [ ] **AC-UX-2:** Loading/error/upgrade/empty states unchanged except trialing no longer hits upgrade.
- [ ] **AC-UX-3:** 375/768/1280 unchanged.
- [ ] **AC-UX-4:** No a11y regression on board/upgrade card.
- [ ] **AC-UX-5:** en/es upgrade strings unchanged for Free.

## Requirements

1. `GET /api/billing/plan-features` resolves `planId` from the subscription when status is in the paid-effective set: at least `active` and **`trialing`**; include `past_due` for grace parity.
2. Explicitly **exclude** `paused`, `canceled`, `incomplete`, etc. from paid planId (fall back to Free features unless product says otherwise).
3. Prefer reusing `isPaidSubscriptionEffective` (or shared helper) to avoid a third divergent status list.
4. Tests cover trialing Standard → `live_status_board` true.

## Acceptance criteria

| AC | Requirement | Test |
|----|-------------|------|
| **AC-1** | Trialling `plan_necessary_month` → response `planId` Standard + `live_status_board: true` | `plan-features` route/unit test |
| **AC-2** | Trialling `plan_pro_month` → Pro + board true | same |
| **AC-3** | Free `active` → board false (unless explicit feature flag) | same |
| **AC-4** | `paused` paid sub → not entitled to board (Free/false) | same |
| **AC-5** | `past_due` paid → board true (grace) | same |
| **AC-6** | LiveStatusBoard does not show upgrade copy for trialing Standard (component with mocked plan-features or e2e QA) | component/e2e |
| **AC-7** | Audit: no other `status === 'active'`-only planId feature gate remains without justification; `detachPaymentMethod` default-PM guard uses paid-effective statuses (or tracked follow-up) | checklist in PR / this spec table |
| **AC-UX-1…5** | See Análisis UX previo | manual |

## Data model & API

- No schema change.
- `GET /api/billing/plan-features` contract unchanged; only `planId` / features values for trialing change.

## Edge cases

- Subscription null → Free features (unchanged).
- Explicit `features.live_status_board: false` on a paid plan still wins inside `getLiveStatusBoardAccess`.
- Multiple rows: `getUserSubscription` already resolves the paid row (KAN-272 drop Free on paid) — do not reintroduce Free masking.

## Open questions (with recommendations) — APPLIED

1. **Include `past_due` in plan-features?**  
   **Rec:** Yes — match `isPaidSubscriptionEffective` / KAN-148 full access in grace.  
   **Applied:** `getEffectivePlanId` uses `isPaidSubscriptionEffective` (includes `past_due`).

2. **Should `paused` ever see the board read-only?**  
   **Rec:** No for this ticket; keep upgrade/no-board. Read-only company rules are separate (`company-access`).  
   **Applied:** `paused` falls back to Free features (AC-4 test).

3. **Export shared `getEffectivePlanId(sub)`?**  
   **Rec:** Yes, small helper used by plan-features (and optionally plan-limits later) to prevent drift.  
   **Applied:** `getEffectivePlanId` + `getLiveStatusBoardAccess` in `subscription-utils.ts`.

## As built

- **What shipped:** `getEffectivePlanId` / `getLiveStatusBoardAccess` in subscription-utils; plan-features uses paid-effective statuses (`active`|`trialing`|`past_due`); `detachPaymentMethod` default-PM guard aligned; unit + component tests; evidence screenshots under `docs/evidence/kan-282/`.
- **PR:** https://github.com/AGASocial/caicos-pool-service/pull/134 (squash `bc5b00b` on develop)
- **Release:** https://github.com/AGASocial/caicos-pool-service/pull/136 (merge `baf7484` on main)
- **Deploy:** Production cadenza.web id `8554804683` (sha baf7484); smoke login/plans 200; `/es/auth/signup` 404 (route is `/es/auth/register` → 200)
- **Jira:** https://agasocial.atlassian.net/browse/KAN-282
- **Delta vs plan:** none material. Open questions applied as recommended.
