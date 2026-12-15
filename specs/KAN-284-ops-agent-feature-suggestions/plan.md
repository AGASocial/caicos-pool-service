# KAN-284 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-284 |
| **Status** | Draft |

## Approach

1. **Docs first.** Gabriel approves this spec (incl. Análisis UX previo + migration SQL) before any shared-DB apply or app code.
2. After approval: land additive migration `cadenza_feature_suggestions` (+ rollback) via the usual Supabase migration path — **not** from this docs branch.
3. Extend `admin-portal/src/lib/ops-agent/tools.ts`: add `save_feature_suggestion` to `OPS_AGENT_TOOL_NAMES` and `createOpsAgentTools`. Insert with `ctx.client` (user JWT + RLS). Keep logging via `logToolCall`.
4. Update `buildOpsAgentInstructions` in `prompt.ts` so the model confirms before calling the tool and still refuses job/route writes.
5. Optional review path (recommended): cron `GET /api/cron/feature-suggestions-digest` modeled on `monday-digest` (`lib/monday-digest-config.ts`, `lib/email/digest-mailer.ts` patterns). Register in `admin-portal/vercel.json`. Flag default off. Recipients from env only.
6. Unit tests mapped to ACs; local E2E with QA tenants only if chat confirmation path needs it. No production env flips in the implementation ticket without Gabriel.

## Migration

**REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** — do **not** apply from this docs branch. Prod and develop share one database.

Follows supabase-postgres-best-practices: RLS enabled + forced for authenticated access patterns; indexes on FK / filter columns (`company_id`, `status`, `created_at`); revoke from `anon`; grant narrowly to `authenticated` / `service_role`.

### Forward SQL (proposed)

```sql
-- KAN-284: Feature suggestions captured via ops-agent (after user confirm)
-- Additive only. Idempotent.
-- REQUIERE APROBACIÓN DE GABRIEL (BD compartida)
--
-- ROLLBACK: supabase/migrations/rollback/YYYYMMDDHHMMSS_feature_suggestions_rollback.sql

CREATE TABLE IF NOT EXISTS public.cadenza_feature_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id UUID NOT NULL REFERENCES public.cadenza_companies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.cadenza_profiles(id),
  suggestion_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new'
    CHECK (status IN ('new', 'reviewed', 'planned', 'declined')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cadenza_feature_suggestions_text_len
    CHECK (char_length(suggestion_text) BETWEEN 1 AND 2000)
);

COMMENT ON TABLE public.cadenza_feature_suggestions IS
  'KAN-284: product feature suggestions from office users via ops-agent after explicit confirm.';

CREATE INDEX IF NOT EXISTS idx_cadenza_feature_suggestions_company_created
  ON public.cadenza_feature_suggestions (company_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cadenza_feature_suggestions_status_created
  ON public.cadenza_feature_suggestions (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_cadenza_feature_suggestions_user
  ON public.cadenza_feature_suggestions (company_id, user_id, created_at DESC);

DROP TRIGGER IF EXISTS set_updated_at ON public.cadenza_feature_suggestions;
CREATE TRIGGER set_updated_at
  BEFORE UPDATE ON public.cadenza_feature_suggestions
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at();

ALTER TABLE public.cadenza_feature_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cadenza_feature_suggestions FORCE ROW LEVEL SECURITY;

-- Company users: read own company only
DROP POLICY IF EXISTS "Company members can view own company feature suggestions"
  ON public.cadenza_feature_suggestions;
CREATE POLICY "Company members can view own company feature suggestions"
  ON public.cadenza_feature_suggestions FOR SELECT
  TO authenticated
  USING (company_id = public.get_my_company_id());

-- Company office roles: insert for self + own company only
DROP POLICY IF EXISTS "Office staff can insert feature suggestions"
  ON public.cadenza_feature_suggestions;
CREATE POLICY "Office staff can insert feature suggestions"
  ON public.cadenza_feature_suggestions FOR INSERT
  TO authenticated
  WITH CHECK (
    company_id = public.get_my_company_id()
    AND user_id = auth.uid()
    AND public.get_my_role() IN ('owner', 'admin', 'operations')
  );

-- No authenticated UPDATE/DELETE policies on purpose:
-- status triage is service_role (cron/admin scripts) or a later platform API.

REVOKE ALL ON TABLE public.cadenza_feature_suggestions FROM PUBLIC;
REVOKE ALL ON TABLE public.cadenza_feature_suggestions FROM anon;
REVOKE ALL ON TABLE public.cadenza_feature_suggestions FROM authenticated;
GRANT SELECT, INSERT ON TABLE public.cadenza_feature_suggestions TO authenticated;
GRANT ALL ON TABLE public.cadenza_feature_suggestions TO service_role;
```

### Super-admin / cross-company read

There is **no** `super_admin` role in `cadenza_profiles` today. Cross-company review in v1 uses:

1. **Cron + Resend** with `service_role` (or a server route that uses the existing admin client pattern already used by crons) to aggregate rows — never emailed to customers.
2. Optional later: an API that checks `FEATURE_SUGGESTIONS_REVIEWER_EMAILS` against the signed-in user's email before selecting all rows via service role. Documented as follow-up; not required if digest is approved as the only review path.

Do **not** weaken RLS to `USING (true)` for authenticated.

### Rollback SQL (proposed)

```sql
-- Rollback for KAN-284 feature suggestions
-- REQUIERE APROBACIÓN DE GABRIEL (BD compartida)

DROP POLICY IF EXISTS "Office staff can insert feature suggestions"
  ON public.cadenza_feature_suggestions;
DROP POLICY IF EXISTS "Company members can view own company feature suggestions"
  ON public.cadenza_feature_suggestions;
DROP TRIGGER IF EXISTS set_updated_at ON public.cadenza_feature_suggestions;
DROP TABLE IF EXISTS public.cadenza_feature_suggestions;
```

## Components

| Area | Change |
|------|--------|
| DB / migrations | New table + RLS + indexes + rollback (after Gabriel BD approval) |
| Ops-agent | New tool; prompt update; tool-call logging |
| API | Optional `GET /api/cron/feature-suggestions-digest` |
| Admin UI | No Sheet chrome beyond assistant copy; **no** `Navigation.tsx` item |
| Mobile | None |
| Email | Resend digest to reviewer allow-list only; flag default off |

## Env vars (names only — Gabriel pastes values; default off)

| Variable | Purpose |
|----------|---------|
| `FEATURE_SUGGESTIONS_DIGEST_ENABLED` | Truthy `1`/`true`/`yes` to send weekly digest. Unset = off. |
| `FEATURE_SUGGESTIONS_DIGEST_TO` | Comma-separated reviewer emails (Gabriel, PO). |
| `FEATURE_SUGGESTIONS_REVIEWER_EMAILS` | Optional; for a future list API. |
| Existing | `CRON_SECRET`, `RESEND_API_KEY`, `OPS_AGENT_ENABLED` |

Do **not** set production flags in the implementation ticket without Gabriel.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Accidental ops writes via "feature" prompts | Prompt + tool list still have no job write tools; E2E: reassignment ask writes nothing |
| Save without confirm | Prompt rules + fake-provider tests; tool description requires confirmed text only |
| Cross-tenant leak | RLS on `company_id`; dual-QA E2E |
| Emailing customers | Digest recipients only from env allow-list; non-prod QA guard |
| Shared DB mistake | Explicit Gabriel approval gate; rollback file ready |
| Nav churn | No main-menu item; digest-only review |

## Test plan

- Unit: tool insert fields; reject empty/too-long text; access gate; digest flag off / missing secret; recipient parsing.
- Prompt / fake provider: confirmation required before tool invocation.
- RLS: company isolation; no UPDATE as authenticated.
- E2E (QA tenants, flag on locally): confirm → saved reply; cancel → no row.
- Manual: en/es confirmation copy; smoke cron skipped when flag off.

## Rollout

1. Gabriel approves spec + SQL.
2. Implementation branch applies migration, ships tool + digest behind flags off.
3. Merge `develop` → `main` as usual; leave digest flag unset in production until Gabriel enables.
4. As-built + Done.
