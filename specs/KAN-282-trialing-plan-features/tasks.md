# KAN-282 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-282

## Planning

- [x] 1.1 SDD `specs/KAN-282-trialing-plan-features/{spec,plan,decisions,tasks}.md`
- [x] 1.2 Gabriel approves (14 Dec 2026 7:35 PM)

## Implementation

- [x] 2.1 Change plan-features planId resolution to paid-effective statuses (AC-1..5)
- [x] 2.2 Prefer shared helper with `isPaidSubscriptionEffective`
- [x] 2.3 Unit tests status matrix; stop relying only on duplicated local helper tests
- [x] 2.4 Component/e2e: trialing Standard does not show upgrade string (AC-6)
- [x] 2.5 Re-audit `status === 'active'` gates (AC-7); fix `detachPaymentMethod` default-PM guard for trialing/past_due
- [x] 2.6 As-built + PR; Status → Built
