# Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-283

## 1. Planning

- [x] 1.1 SDD + OpenSpec; Gabriel approved 14 Dec 2026
- [x] 1.2 Apply open-question recommendations (422, subscription default, detach orphan)

## 2. Implementation

- [x] 2.1 Stripe adapter preserves decline_code as PaymentGatewayError CARD_DECLINED
- [x] 2.2 POST/PATCH payment-methods → 422 for card errors
- [x] 2.3 en/es map + AddPaymentMethodForm toast mapping
- [x] 2.4 Unit tests (mocks / pm_card_* names only)
- [x] 2.5 Set subscription.default_payment_method when applicable
- [ ] 2.6 PR → develop; release; As built + archive
