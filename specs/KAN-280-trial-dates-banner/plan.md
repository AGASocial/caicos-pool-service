# KAN-280 — Plan

Jira: https://agasocial.atlassian.net/browse/KAN-280

## Approach

1. Add `admin-portal/src/lib/billing/stripe-subscription-periods.ts` as the single source of truth for period start/end (item → root; trial_* while trialing/paused).
2. Replace `StripeAdapter.extractPeriodEnd` and all period-start reads with that helper; update `StripeWebhookNormalizer.extractSubscriptionData` the same way (omit invalid ISO dates).
3. Billing page: if `status === 'trialing'`, show `trialEndsLabel` + date; next payment → `noPaymentRequired` for trialing/paused.
4. Register: company signup `next=/{locale}/onboarding`; invite keeps `/{locale}`.
5. Unit tests + OpenSpec change + SDD folder; PR → develop → main; document resync; no prod writes.

## Worktree

`~/wt/kan-280` from `origin/develop`, branch `fix/kan-280-trial-dates`. Do not touch `~/wt/kan-68` or the main checkout branch.
