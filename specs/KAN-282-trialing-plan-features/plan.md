# KAN-282 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-282 |
| **Status** | Draft |

## Approach

1. In `admin-portal/src/app/api/billing/plan-features/route.ts`, replace  
   `subscription.status === 'active'`  
   with paid-effective check: reuse `isPaidSubscriptionEffective(subscription)` from `subscription-utils.ts` (or extract `getEffectivePlanId`).
2. When effective → `planId = subscription.planId`; else → `plan_free`.
3. Keep `getLiveStatusBoardAccess` as-is.
4. Expand tests beyond the inlined helper copy in `plan-features/__tests__/route.test.ts` — cover status matrix (trialing/active/past_due/paused/free). Prefer testing the route module or extracted helper rather than only a duplicated local function.
5. Optional: component test that upgrade card is absent when plan-features returns board true for trialing.
6. Re-run audit grep for `status === 'active'` plan gates before PR.

## Migration

**None.**

## Components

| Area | Change |
|------|--------|
| DB | None |
| API | `plan-features/route.ts` (+ shared helper if extracted) |
| Admin UI | None required (board already honors API) |
| Mobile | None |
| Email | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Accidentally entitling `paused` | Explicit test AC-4; helper excludes paused |
| Divergent status lists again | Single helper shared with subscription-utils |

## Test plan

- Unit: status × planId matrix for plan-features.
- Component/e2e: trialing QA tenant sees board, not upgrade string.
- Regression: Free still upgrade.

## Rollout

- Ship with normal admin-portal deploy; no flag; no DB.
