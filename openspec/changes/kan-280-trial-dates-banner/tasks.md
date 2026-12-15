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
- [ ] 3.3 web-design-guidelines on billing page; screenshots 1280/375 for PR

## 4. Ship

- [ ] 4.1 PR → develop; CI; squash merge (`gh auth switch --user byagasocial`)
- [ ] 4.2 Release develop → main (merge commit); smoke login/signup/plans
- [ ] 4.3 As built + archive; document resync (no unapproved prod writes)
