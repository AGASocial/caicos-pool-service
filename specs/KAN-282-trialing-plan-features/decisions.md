# KAN-282 — Decision log

Jira: https://agasocial.atlassian.net/browse/KAN-282

---

## ADR-001: Trialling paid plan = paid plan features

**Status:** Accepted (Gabriel 14 Dec 2026)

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

**Status:** Accepted (Gabriel 14 Dec 2026)

### Context

Only LiveStatusBoard consumes plan-features today, but the API is the feature-gate surface.

### Decision

Fix `GET /api/billing/plan-features`. Do not hardcode trialing exceptions in the React board.

### Consequences

Future feature gates using the same endpoint inherit the correct rule.

---

## ADR-003: Same-class `detachPaymentMethod` guard

**Status:** Accepted (Gabriel 14 Dec 2026) — fixed in this ticket

### Context

`BillingService.detachPaymentMethod` only looks up `status === 'active'` before blocking deletion of the default PM. A trialing paid sub would skip the guard.

### Decision

Include in this ticket (or an explicit one-line follow-up): use paid-effective statuses (`active` | `trialing` | `past_due`) when deciding whether a default PM may be removed.

### Consequences

Aligns with `isPaidSubscriptionEffective`; prevents removing the only card during trial.
