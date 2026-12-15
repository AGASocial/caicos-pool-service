# KAN-288 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-288 |
| **Status** | Draft |

## Approach

1. **Docs first.** Gabriel approves `spec.md` (UX + ADR-001 no migration) before app code.
2. Jobs tab (`technician-app/app/(app)/(tabs)/index.tsx`):
   - Compute `closedCount` via `isJobClosedForDay`.
   - When `jobs.length > 0 && closedCount === jobs.length`, show Close day CTA (`testID="tech-close-day"`).
   - Optionally align progress numerator/copy with closed-for-day (ADR-002).
3. Summary `Modal` / bottom sheet: counts + FlatList of today’s jobs with status labels; Cancel / Confirm.
4. On confirm: set local acknowledgment (`AsyncStorage` key e.g. `closeDay:<userId>:<yyyy-mm-dd>` in device local TZ). Show success copy. No Supabase write.
5. Maestro: extend `04-close-day.yaml` to tap Close day, assert sheet, confirm, assert success.
6. Docs: `docs/qa/app-tecnico.md` §8; note in FINDINGS.md that the gap is closed after ship.
7. Admin: **zero** portal code required for v1 beyond optional doc cross-link to Live Status Board. **No** `Navigation.tsx` change.

## Grounding (code / docs)

| Path | Role |
|------|------|
| `technician-app/app/(app)/(tabs)/index.tsx` | Daily Progress card only |
| `technician-app/lib/jobStatusDisplay.ts` | `isJobClosedForDay` |
| `scripts/sim-company/maestro/04-close-day.yaml` | Proxy assertion today |
| `docs/specs/FEATURE-TECHNICIAN-APP.md` | End-of-day narrative |
| `docs/business/IMPLEMENTATION-ROADMAP.md` | End-of-Day Summary checklist |
| `admin-portal` Live Status Board | Existing office view of Done/Skipped |

## Migration

**None for v1 (recommended).**

### Optional deferred table (NOT recommended)

Only if Gabriel requires a server-side “tech declared day closed” audit event:

**REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** — do **not** apply from this docs branch.

```sql
-- OPTIONAL / DEFERRED — KAN-288 technician day closure acknowledgment
-- REQUIERE APROBACIÓN DE GABRIEL (BD compartida)
--
-- ROLLBACK: DROP TABLE IF EXISTS public.cadenza_technician_day_closures;

CREATE TABLE IF NOT EXISTS public.cadenza_technician_day_closures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.cadenza_companies(id) ON DELETE CASCADE,
  technician_id UUID NOT NULL REFERENCES public.cadenza_profiles(id),
  work_date DATE NOT NULL,
  closed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_count INT NOT NULL DEFAULT 0,
  skipped_count INT NOT NULL DEFAULT 0,
  open_count INT NOT NULL DEFAULT 0,
  UNIQUE (technician_id, work_date)
);

CREATE INDEX IF NOT EXISTS idx_cadenza_tech_day_closures_company_date
  ON public.cadenza_technician_day_closures (company_id, work_date DESC);

ALTER TABLE public.cadenza_technician_day_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cadenza_technician_day_closures FORCE ROW LEVEL SECURITY;

CREATE POLICY "Tech insert own day closure"
  ON public.cadenza_technician_day_closures FOR INSERT TO authenticated
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND technician_id = auth.uid()
  );

CREATE POLICY "Company members read day closures"
  ON public.cadenza_technician_day_closures FOR SELECT TO authenticated
  USING (company_id = public.get_my_company_id());

REVOKE ALL ON TABLE public.cadenza_technician_day_closures FROM PUBLIC;
REVOKE ALL ON TABLE public.cadenza_technician_day_closures FROM anon;
GRANT SELECT, INSERT ON TABLE public.cadenza_technician_day_closures TO authenticated;
GRANT ALL ON TABLE public.cadenza_technician_day_closures TO service_role;
```

**Rollback:**

```sql
DROP TABLE IF EXISTS public.cadenza_technician_day_closures;
```

Admin UI for this table is **out of scope** even if the table is approved later — still no new main-nav item; surface under existing Jobs/Dashboard only if a follow-up ticket asks.

## Rollback (app)

Revert technician-app PR. Maestro returns to progress-only assertion. No schema rollback if none applied.

## Cost

**Migration:** none (v1). **Monthly cost:** $0.

## Test mapping

| AC | Test |
|----|------|
| AC-1, AC-2 | Unit helpers + component tests for enablement/counts |
| AC-3 | Code review — no migration in PR |
| AC-4 | Doc note + manual admin smoke on Live Status Board (QA tenant) |
| AC-5 | Maestro `04-close-day.yaml` + checklist §8 |
| AC-6 | Cancel path unit/UI test |
| AC-UX-* | Screenshots on Simulator for sheet + success |
