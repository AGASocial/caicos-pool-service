# KAN-282 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-282

## Planning

- [ ] 1.1 SDD `specs/KAN-282-trialing-plan-features/{spec,plan,decisions,tasks}.md`
- [ ] 1.2 Gabriel approves

## Implementation (after approval — not this branch)

- [ ] 2.1 Change plan-features planId resolution to paid-effective statuses (AC-1..5)
- [ ] 2.2 Prefer shared helper with `isPaidSubscriptionEffective`
- [ ] 2.3 Unit tests status matrix; stop relying only on duplicated local helper tests
- [ ] 2.4 Component/e2e: trialing Standard does not show upgrade string (AC-6)
- [ ] 2.5 Re-audit `status === 'active'` gates (AC-7); fix or ticket `detachPaymentMethod` default-PM guard for trialing/past_due
- [ ] 2.6 As-built + PR; Status → Built
