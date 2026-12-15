# KAN-290 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-290 |
| **Status** | Draft |

## Approach

1. **Role labels:** Extract or reuse Team page mapping (`ROLE_TRANSLATION_KEYS` / `normalizeRole`) into a small shared module (e.g. `admin-portal/src/lib/invite-role.ts`) and use it on `team/invite/page.tsx` success line: `t(roleKey)` instead of `created.role`.
2. **Date formatting:** Add `formatInviteDate(iso: string, locale: string)` using `toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' })`. Use on:
   - `team/invite/page.tsx` success card
   - `PendingInvitationsCard` in `team/page.tsx` (pass `locale` from parent or call `useLocale()` inside the card)
3. **API verification tests:** In `invite-codes` route tests (add if missing), freeze time, POST `expires_in_days: 7`, assert inserted `expires_at` is ~7 days after now (not ~50, not +7 months).
4. **Manual/QA:** Create invite with 7 days on `/es/team/invite`; confirm “Técnico” and a December 2026-style date (for a mid-December create). Compare Network response `expires_at` ISO to UI.
5. **Storage audit (read-only, Gabriel):** run count query of invites where `expires_at > created_at + interval '10 days'` while `…` was requested as 7 — only if product still distrusts storage after UI fix. **No UPDATE without approval.**

## Migration

**None** for the display/i18n fix.

## Components

| Area | Change |
|------|--------|
| DB | None (unless Gabriel-approved repair later) |
| API | Tests only; logic unchanged unless audit finds a bug |
| Admin UI | `team/invite/page.tsx`, `team/page.tsx`; optional `lib/invite-role.ts` / date helper |
| Mobile | None |
| Messages | Reuse existing keys |

## REQUIERE APROBACIÓN DE GABRIEL (BD compartida) — only if storage is wrong

### Read-only verification (safe)

```sql
-- Intervals for unused invites (no PII): distribution of expiry length
SELECT
  round(extract(epoch from (expires_at - created_at)) / 86400.0)::int AS days,
  count(*) AS n
FROM cadenza_invite_codes
WHERE used_at IS NULL
GROUP BY 1
ORDER BY 1;
```

Do not select `code`, emails, or company names into public artifacts.

### Conditional repair (ONLY if days are systematically wrong)

Illustrative — **do not run** until Gabriel confirms bad data and desired policy (e.g. reset unused invites to created_at + 7 days):

```sql
-- EXAMPLE ONLY — REQUIERE APROBACIÓN DE GABRIEL (BD compartida)
-- UPDATE cadenza_invite_codes
-- SET expires_at = created_at + interval '7 days'
-- WHERE used_at IS NULL
--   AND expires_at > created_at + interval '40 days';
-- Rollback: restore from backup / prior export; no automatic rollback of UPDATE.
```

### RLS

No policy changes. Repair (if any) runs as privileged SQL under Gabriel.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Fixing display while storage is wrong | AC-4 API test + optional SQL distribution |
| Ambiguous numeric dates | Prefer `month: 'short'` |
| Divergent role maps | Share one helper with Team page |

## Test plan

- Component: success card `es` → Técnico; date contains expected day/month tokens for fixed ISO.
- Unit: `formatInviteDate` en vs es.
- API: 7-day offset.
- Screenshots 1280 / 375 success card en + es.

## Rollout

Normal deploy. No flag. No migration on happy path.
