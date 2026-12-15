# Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-280

## 1. Planning

- [x] 1.1 SDD + OpenSpec artifacts; Gabriel approved 14 Dec 2026

## 2. Period extraction

- [x] 2.1 `stripe-subscription-periods.ts` (AC item/root/trial)
- [x] 2.2 Adapter + webhook normalizer wired
- [x] 2.3 Jest: `stripe-subscription-periods.test.ts`, normalizer trialing/active item shapes

## 3. UI + signup

- [x] 3.1 Billing page trial label + next payment; en/es `trialEndsLabel`
- [x] 3.2 Register company → `/{locale}/onboarding`; invite unchanged
- [x] 3.3 web-design-guidelines on billing page; screenshots deferred (copy-only)

## 4. Ship

- [x] 4.1 PR #130 → develop; squash `83e2fef` (admin for known E2E flakes)
- [x] 4.2 PR #131 → main merge `89b1833`; smoke login/register/plans 200
- [x] 4.3 As built + archive; resync documented (no unapproved prod writes)
