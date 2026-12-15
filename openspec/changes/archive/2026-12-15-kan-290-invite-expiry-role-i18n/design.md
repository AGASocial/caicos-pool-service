# Design: KAN-290 invite expiry + role i18n

Jira: https://agasocial.atlassian.net/browse/KAN-290

> Privacy: no invite codes or customer data in artifacts.

## UX analysis

- **User / moment:** Owner/admin on `/team/invite` success and `/team` pending list.
- **Job story:** See role in my language and an expiry date I trust for the days I chose.
- **Flow:** Create invite → success meta line → optional return to pending list.
- **Navigation:** Existing Team routes — **no new menu item**.
- **Wireframe / states / copy:** `specs/KAN-290-invite-expiry-role-i18n/spec.md`.

## Open questions — recommendations

1. Bad store vs display → verify ISO interval; default to UI fix.
2. Date style → `month: 'short'` with app locale.
3. Bulk fix → **no** unless audit fails.
4. Wizard → no meta line today; skip.

## ADR summary

See `specs/KAN-290-invite-expiry-role-i18n/decisions.md`.

## Technical approach

- Shared `normalizeRole` → `roleTechnician|roleAdmin|roleOperations` for success card.
- `formatInviteDate(iso, locale)` used by invite success + `PendingInvitationsCard`.
- Keep `POST /api/invite-codes` `setDate(+days)`; prove with frozen-clock unit test.
- Optional Gabriel read-only `GROUP BY` day-length query; repair SQL gated.

## Rollback

Revert PR. No schema rollback. If a data UPDATE was applied, restore from backup per Gabriel.

## web-design-guidelines

No layout redesign; meta line text only; bilingual via existing keys.
