# Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-282

## 1. Planning

- [x] 1.1 SDD + OpenSpec; Gabriel approved 14 Dec 2026
- [x] 1.2 Apply open-question recommendations (past_due yes; paused no; shared helper yes)

## 2. Implementation

- [x] 2.1 `getEffectivePlanId` + `getLiveStatusBoardAccess` in subscription-utils (AC-1..5)
- [x] 2.2 plan-features route uses `getEffectivePlanId`
- [x] 2.3 Unit tests status matrix (`plan-features/__tests__/route.test.ts`)
- [x] 2.4 Component: trialing Standard no upgrade copy (AC-6)
- [x] 2.5 Audit + fix `detachPaymentMethod` paid-effective guard (AC-7)
- [x] 2.6 web-design-guidelines note on LiveStatusBoard (entitlement-only)

## 3. Ship

- [x] 3.1 PR → develop (squash); screenshots + CI comment
- [x] 3.2 Release develop → main; smoke admin.cadenzaops.com
- [x] 3.3 As built + OpenSpec archive
