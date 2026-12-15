# KAN-280 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-280

## Planning

- [x] 1.1 SDD `specs/KAN-280-trial-dates-banner/{spec,plan,decisions,tasks}.md` with AC → tests
- [x] 1.2 OpenSpec `openspec/changes/kan-280-trial-dates-banner/`
- [x] 1.3 Gabriel approved (Dec 14, 2026)

## Implementation

- [x] 2.1 `stripe-subscription-periods.ts` (item → root; trial_* while trialing/paused)
- [x] 2.2 Adapter + webhook normalizer use the helper
- [x] 2.3 Billing page trial label + no next payment (en/es `trialEndsLabel`)
- [x] 2.4 Company signup → `/{locale}/onboarding`
- [x] 2.5 Unit tests AC-1..5, AC-8
- [ ] 2.6 web-design-guidelines on billing page
- [ ] 2.7 PR → develop (screenshots, no video); CI green; squash merge
- [ ] 2.8 Release develop → main (merge commit); smoke admin login/signup + `/api/billing/plans`
- [ ] 2.9 As built + `openspec archive`; document resync (no unapproved prod writes)
