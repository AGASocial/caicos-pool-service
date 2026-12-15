# KAN-289 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-289 |
| **Status** | Implementing — **code-only** (migration SQL below not applied)

## Approach (shipped)

1. `admin-portal/src/lib/default-visit-reasons.ts` — seven defaults + `ensureDefaultVisitReasons`.
2. `GET /api/visit-reasons` and `GET /api/jobs/form-data` call ensure when company catalog is empty (owner/admin RLS insert).
3. Admin UI: `visitKindsEmpty` + dispatch placeholder `visitKindPlaceholderRequired`.
4. Shorter cache / `no-store` after seed.
5. Unit tests for ensure + i18n.
6. Optional DB trigger + backfill SQL remains below — **REQUIERE APROBACIÓN** — do not run.

## Deferred approach (migration — not this PR)

1. Add `public.seed_visit_reasons_for_company` + call from `handle_new_user`.
2. Backfill companies with zero visit reasons.
3. Sync `docs/schema.sql`.

## Components

| Area | Change |
|------|--------|
| DB | New seed function; replace `handle_new_user`; one-time backfill |
| API | Optional cache header tweak on `visit-reasons/route.ts` |
| Admin UI | Empty state + copy on `jobs/new/page.tsx`; `messages/en.json` / `es.json` |
| Mobile | None |
| Docs | `docs/schema.sql` |

## Migration

**Required** (shared DB). Prefer **no** schema shape change — function + data only.

---

## REQUIERE APROBACIÓN DE GABRIEL (BD compartida)

Do **not** run against production/staging from automated tooling. Gabriel reviews, runs in Supabase SQL editor or via approved migration deploy, and confirms counts.

### Forward SQL (illustrative — implement as a dated file under `supabase/migrations/`)

```sql
-- KAN-289: restore default visit reasons on signup + backfill empty companies

CREATE OR REPLACE FUNCTION public.seed_visit_reasons_for_company(p_company_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.cadenza_visit_reasons (company_id, slug, label, sort_order) VALUES
    (p_company_id, 'routine', 'Routine service', 0),
    (p_company_id, 'repair', 'Repair', 10),
    (p_company_id, 'warranty', 'Warranty', 20),
    (p_company_id, 'opening', 'Opening', 30),
    (p_company_id, 'quote', 'Quote / estimate', 40),
    (p_company_id, 'callback', 'Callback', 50),
    (p_company_id, 'other', 'Other', 100)
  ON CONFLICT ON CONSTRAINT cadenza_visit_reasons_company_slug_unique DO NOTHING;
END;
$$;

-- Replace handle_new_user: keep email_confirmed_at + cant-service; add visit-reason seed.
-- (Full function body must be copied from the latest migration and patched — do not drop cant-service.)

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_company_id UUID;
  meta_company_id TEXT;
  meta_role TEXT;
BEGIN
  IF NEW.raw_user_meta_data->>'company_name' IS NOT NULL AND trim(NEW.raw_user_meta_data->>'company_name') != '' THEN
    INSERT INTO cadenza_companies (name)
    VALUES (trim(NEW.raw_user_meta_data->>'company_name'))
    RETURNING id INTO new_company_id;

    INSERT INTO cadenza_profiles (id, company_id, role, full_name, email_confirmed_at)
    VALUES (
      NEW.id,
      new_company_id,
      'owner',
      COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), NEW.email),
      NEW.email_confirmed_at
    );

    PERFORM public.seed_cant_service_reasons_for_company(new_company_id);
    PERFORM public.seed_visit_reasons_for_company(new_company_id);

    RETURN NEW;
  END IF;

  meta_company_id := NULLIF(trim(NEW.raw_user_meta_data->>'company_id'), '');
  IF meta_company_id IS NOT NULL AND meta_company_id ~ '^[0-9a-fA-F-]{36}$' THEN
    meta_role := COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'role'), ''), 'technician');
    IF meta_role NOT IN ('owner', 'admin', 'technician', 'operations') THEN
      meta_role := 'technician';
    END IF;

    INSERT INTO cadenza_profiles (id, company_id, role, full_name, email_confirmed_at)
    VALUES (
      NEW.id,
      meta_company_id::UUID,
      meta_role,
      COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), NEW.email),
      NEW.email_confirmed_at
    );
  END IF;

  RETURN NEW;
END;
$$;

-- Backfill: only companies with zero visit reasons
INSERT INTO public.cadenza_visit_reasons (company_id, slug, label, sort_order)
SELECT c.id, v.slug, v.label, v.ord
FROM public.cadenza_companies c
CROSS JOIN (VALUES
  ('routine', 'Routine service', 0),
  ('repair', 'Repair', 10),
  ('warranty', 'Warranty', 20),
  ('opening', 'Opening', 30),
  ('quote', 'Quote / estimate', 40),
  ('callback', 'Callback', 50),
  ('other', 'Other', 100)
) AS v(slug, label, ord)
WHERE NOT EXISTS (
  SELECT 1 FROM public.cadenza_visit_reasons r WHERE r.company_id = c.id
)
ON CONFLICT ON CONSTRAINT cadenza_visit_reasons_company_slug_unique DO NOTHING;
```

### Pre-flight count (read-only)

```sql
SELECT count(*) AS companies_with_zero_visit_reasons
FROM cadenza_companies c
WHERE NOT EXISTS (
  SELECT 1 FROM cadenza_visit_reasons r WHERE r.company_id = c.id
);
```

Do not print company names or customer data in tickets/logs.

### Rollback SQL

```sql
-- Remove only rows that match the default seed slugs AND were inserted for
-- companies that had zero reasons before backfill is hard to invert precisely.
-- Safe rollback of FUNCTION behavior:

CREATE OR REPLACE FUNCTION public.handle_new_user()
-- restore previous body from 20260621120000_cant_service_reasons.sql
-- (cant-service only; no visit-reason PERFORM)
…

DROP FUNCTION IF EXISTS public.seed_visit_reasons_for_company(UUID);

-- Data rollback (optional, destructive): delete default slugs only where
-- company has exactly those 7 slugs and no jobs reference them — Gabriel decides.
-- Prefer leaving seeded rows in place if the function rollback is enough.
```

### RLS

- Table already has RLS (`Users can view company visit reasons`, `Admins can manage visit reasons`).
- Seed runs as `SECURITY DEFINER` inside the signup trigger — same trust model as cant-service seed.
- No new policies required.
- Backfill runs as migration/owner role; does not weaken tenant isolation.

---

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Rewriting `handle_new_user` drops another seed again | Start from latest migration body; checklist: email_confirmed_at, cant-service, visit-reasons |
| Backfill duplicates | `WHERE NOT EXISTS` + unique slug conflict do nothing |
| Edge cache serves [] after backfill | Empty copy + optional shorter cache; wait up to 1h or redeploy |
| Inline create scope creep | Deferred (ADR) |

## Test plan

- Unit/integration: seed function idempotent.
- E2E or API: new company → `GET /api/visit-reasons` ≥ 7.
- E2E: dispatch create with selected reason (no customer PII in fixtures — use QA tenant naming conventions).
- UI: empty list shows `visitKindsEmpty`.

## Rollout

1. Gabriel approves spec + SQL.
2. Ship migration via normal Supabase process.
3. Deploy admin empty-state copy.
4. Smoke: QA signup → Trabajo puntual shows types.
