# Proposal: Invitation expiry locale formatting and translated role

Jira: https://agasocial.atlassian.net/browse/KAN-290

Related: invite codes API `admin-portal/src/app/api/invite-codes/route.ts`; Team UI; [KAN-281](https://agasocial.atlassian.net/browse/KAN-281) wizard invites.

SDD: `specs/KAN-290-invite-expiry-role-i18n/`. Gabriel approves before implementation.

## Why

The invite success card shows the raw role enum (`technician`) in the ES UI and formats `expires_at` with the browser locale (not the app locale), producing confusing dates (report: expected ~7 days out, saw `2/3/2027`). Pending invitations already translate the role but share the locale-blind date formatting.

## What Changes

- Show i18n role labels on the invite success card (reuse Team mapping).
- Format invitation expiry with the **app locale** (prefer unambiguous month style) on success + pending list.
- Add/extend tests that `expires_in_days: 7` stores ~7-day offsets.
- Document read-only verification / conditional repair of stored expiries **only if** samples prove bad data (Gabriel approval).

## Non-goals

- No schema migration on the happy path.
- No new Team menu items.
- No bulk UPDATE of invites without Gabriel proof + OK.
- No Stripe/Jira/production writes from this docs change.

## Capabilities

### New Capabilities

- `team-invitations`: Admin-portal invitation presentation — localized role labels and locale-correct expiry dates, with correct day-based expiry computation preserved.

### Modified Capabilities

None.

## Impact

- **Admin portal:** `team/invite/page.tsx`, `team/page.tsx`, small helper(s), tests.
- **Database:** none unless Gabriel-approved repair.
- **Monthly cost:** $0.
- **Rollback:** revert the PR.
