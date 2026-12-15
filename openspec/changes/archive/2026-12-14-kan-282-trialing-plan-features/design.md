# Design: KAN-282

Jira: https://agasocial.atlassian.net/browse/KAN-282

> Privacy: no customer or staff data. No secrets. **No migrations.**

## UX analysis

### User and moment

Owner/admin on Hoy during a paid trial expects the Live Status Board.

### Job story

When I am trialing Standard or Pro, I want the board to work like the paid plan.

### Flow

1. Trialling Standard opens `/dashboard`.
2. `GET /api/billing/plan-features` → `live_status_board: true`.
3. Board renders (no upgrade card). Free still sees upgrade.

### Where it lives

Existing Live Status Board on Hoy. **No new menu item.**

### Wireframe

No layout change — only incorrect upgrade state removed for trialing.

### States

| State | After fix |
|-------|-----------|
| Free | Upgrade card |
| Standard/Pro trialing / active / past_due | Full board |
| paused | No paid board |
| plan-features error | Existing error + Retry |

### Copy

No new strings. Existing upgrade copy for Free only (en/es unchanged).

## Open questions — applied recommendations

1. **Include `past_due`?** Yes — match `isPaidSubscriptionEffective` / KAN-148.
2. **Paused read-only board?** No — keep upgrade/no-board.
3. **Export `getEffectivePlanId`?** Yes — shared helper used by plan-features.

## ADR-001 — Trialling = paid features

Use `isPaidSubscriptionEffective` / `getEffectivePlanId`. Do not use raw `planId` for `paused`/`canceled`.

## ADR-002 — Fix at API

Fix `GET /api/billing/plan-features`; do not special-case the React board.

## ADR-003 — detachPaymentMethod guard

Use paid-effective statuses when blocking default PM removal.

## Rollback

Revert the PR on `develop`/`main`. No schema rollback.

## web-design-guidelines (LiveStatusBoard)

Reviewed upgrade CTA: real `<Link>`, `focus-visible:ring-*`, `min-h-11` touch target; no new UI. No a11y regression expected from entitlement-only change.


## As shipped

- PR [#134](https://github.com/AGASocial/caicos-pool-service/pull/134) → develop (`bc5b00b`); [#136](https://github.com/AGASocial/caicos-pool-service/pull/136) → main (`baf7484` merge).
- E2E known flakes only (`billing-dunning:274`, `billing-stripe:300`); full-flow live board passed.
