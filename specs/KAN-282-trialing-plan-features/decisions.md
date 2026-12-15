# KAN-282 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-282

---

## ADR-001: Trialling paid plan = paid plan features

**Status:** Proposed

### Context

`plan-features` only applied `planId` when `status === 'active'`, so Standard/Pro trials looked like Free to Live Status Board.

### Options

1. Special-case LiveStatusBoard client-side (hack).
2. Treat `trialing` (and `past_due`) like `active` for planId resolution.
3. Always use `subscription.planId` regardless of status.

### Decision

**(2)** Use `isPaidSubscriptionEffective` (or equivalent): `active` | `trialing` | `past_due`, not Free, not expired. Do **not** use raw planId for `paused`/`canceled`.

### Consequences

- Positive: aligns with KAN-272 / KAN-148 / limits helpers.
- Negative: none material.

---

## ADR-002: Fix at API, not only UI copy

**Status:** Proposed

### Context

Only LiveStatusBoard consumes plan-features today, but the API is the feature-gate surface.

### Decision

Fix `GET /api/billing/plan-features`. Do not hardcode trialing exceptions in the React board.

### Consequences

Future feature gates using the same endpoint inherit the correct rule.
