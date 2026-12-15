# KAN-281 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-281 |
| **Status** | Draft |

## Approach

1. **Progress without migration:** pure helper `getSetupProgress(companyId)` reading `cadenza_companies.phone`, technician profiles, properties, routes+stops. Expose via dashboard payload or small GET.
2. **Wire success → wizard:** change `onboarding/success/page.tsx` `handleContinue` to `/wizard` (or `/onboarding/setup`). Optionally Free plan `router.push` in `onboarding/page.tsx` to the same wizard.
3. **Replace stub wizard** (`wizard/page.tsx` + no-op `api/wizard/complete`) with 4 real steps that embed/reuse:
   - Company: new thin PATCH (cite gap: no `/api/companies` today) updating `name` / `phone` / `address` on `cadenza_companies`.
   - Technicians: same body as `team/invite/page.tsx` → `POST /api/invite-codes`.
   - Customer: extract or wrap `PropertyForm` (`components/properties/PropertyForm.tsx`).
   - Route: `POST /api/routes` then create/patch stop with `property_id` + `day_of_week` (patterns from `routes/[id]/page.tsx`).
4. **Hoy card** in `DashboardClient` / dashboard components for office roles; CTA deep-links to first incomplete step.
5. **i18n** keys under existing messages catalogs (en/es).
6. **Tests** mapped to ACs; no Stripe live; QA tenant only in e2e.

## Migration

### Progress storage

**No migration.** Do not add `onboarding_progress` / JSONB column.

### Company city / timezone (only if Gabriel rejects deferral)

**REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** — do **not** apply from a docs branch without Gabriel's explicit OK.

Proposed forward (illustrative only):

```sql
-- REQUIERE APROBACIÓN DE GABRIEL (BD compartida)
ALTER TABLE public.cadenza_companies
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS timezone TEXT;

COMMENT ON COLUMN public.cadenza_companies.timezone IS
  'IANA TZ, e.g. America/Chicago; null = app default';
```

Rollback:

```sql
-- REQUIERE APROBACIÓN DE GABRIEL (BD compartida)
ALTER TABLE public.cadenza_companies
  DROP COLUMN IF EXISTS city,
  DROP COLUMN IF EXISTS timezone;
```

**Recommendation:** ship v1 **without** this migration (see `decisions.md` ADR-001 / ADR-002).

## Components

| Area | Change |
|------|--------|
| DB / migrations | None for progress. City/timezone only with Gabriel OK. |
| API | Setup progress read; company PATCH; reuse invite/properties/routes |
| Admin UI | success CTA; wizard steps; Hoy card; i18n |
| Mobile | None |
| Email / external | None (invite link copy only) |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Hoy card annoys existing QA/op tenants missing phone | Grandfather: card only when zero properties and zero technicians |
| Invite without join looks "done" | Prefer technician profile count for AC-6 |
| Route weekday only on stops, not `routes/new` | Wizard step 4 must create stop with `day_of_week` |
| Double paths `/wizard` vs `/onboarding` confusion | Keep `/onboarding` = plans; setup = `/wizard` |

## Test plan

- Unit: `getSetupProgress` matrix (empty → partial → complete).
- Component: success CTA target; card visibility; skip.
- E2E (QA tenant): checkout success → wizard → skip all → card; complete steps → card gone.
- Manual: 375/1280; en/es; no new nav item.

## Rollout

- Feature on by default after merge; no flag required.
- No shared-DB migration in default path.
- Worktree for implementation later: separate from `~/wt/specs-281-283`; do not touch `~/wt/kan-68` or `~/wt/kan-280`.
