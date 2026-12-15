# KAN-283 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-283

## Planning

- [ ] 1.1 SDD `specs/KAN-283-payment-method-decline/{spec,plan,decisions,tasks}.md`
- [ ] 1.2 Gabriel approves (402 vs 422 + subscription default recommendation)

## Implementation (after approval — not this branch)

- [ ] 2.1 Stripe adapter: classify card/decline errors without dropping `decline_code` (AC-1, AC-2, AC-4)
- [ ] 2.2 `POST`/`PATCH` payment-methods route → 402 for card errors; 500 otherwise (AC-1, AC-3)
- [ ] 2.3 en/es map + AddPaymentMethodForm toast (AC-5, AC-UX-5)
- [ ] 2.4 Unit tests with mocks / `pm_card_*` only (AC-6)
- [ ] 2.5 Optional same PR: set `subscription.default_payment_method` when applicable (AC-7)
- [ ] 2.6 As-built + PR; Status → Built
