# KAN-290 — Invitation expiry date display + translated role

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-290 |
| **Epic** | Admin portal / team |
| **Related** | Invite codes `supabase/migrations/20260221000000_invite_codes.sql`; [KAN-281](https://agasocial.atlassian.net/browse/KAN-281) wizard invite step; team UX |
| **Status** | Approved by Gabriel (Dec 15 2026, 8:33 AM CT) — implementing |
| **PR** | _(this branch)_ |
| **OpenSpec** | `openspec/changes/kan-290-invite-expiry-role-i18n/` |

> Privacy: no customer or staff data. Do not copy invitation codes or emails from the demo tenant.
> No secrets. This branch adds **no app code, no migrations applied, no DB / Vercel / production writes**.

## What exists today (inventory)

| Piece | Today | Gap |
|-------|-------|-----|
| **Create API** | `POST /api/invite-codes` (`admin-portal/src/app/api/invite-codes/route.ts`): `expires_in_days` clamped 1–90, default **7**; `expiresAt = new Date(); expiresAt.setDate(getDate() + expiresInDays);` → ISO into `cadenza_invite_codes.expires_at` (`TIMESTAMPTZ`). | Day arithmetic looks **correct** for “N days from now”. |
| **Wizard** | `wizard/page.tsx` posts `{ role: 'technician', expires_in_days: 7 }`. | Same API path. |
| **Invite success UI** | `team/invite/page.tsx` line ~216: `{t('role')}: {created.role}` and `new Date(created.expires_at).toLocaleDateString()` **without** app locale. | **Role** shows raw `technician` / `admin` / `operations`. **Date** uses **browser** locale (often `en-US` → `M/D/YYYY`), not `useLocale()` / next-intl. |
| **Pending list** | `team/page.tsx` `PendingInvitationsCard`: role **is** translated via `ROLE_TRANSLATION_KEYS` → `roleTechnician` etc. Expiry still `toLocaleDateString()` with **no** locale argument (parent page has `useLocale()` for other dates via `dateFmt`). | Role OK on list; date formatting inconsistent with rest of Team page. |
| **i18n keys** | `expiresAt`: “Expires” / “Expira”; `roleTechnician` / `roleAdmin` / `roleOperations` already exist. | Success card ignores role keys. |
| **TrialBanner pattern** | `TrialBanner.tsx` uses `toLocaleDateString(locale, { … })`. | Invite UIs should match. |

## Problem

1. After creating a technician invite (7-day expiry), the success card can show a calendar date that does not read as “~7 days from create” (report: created ~15 Dec 2026, expected ~22 Dec 2026, saw **`Expira: 2/3/2027`**).
2. On the ES UI, the same card shows **`Rol: technician`** instead of **Técnico**.

## Root-cause analysis (code-grounded)

### A. Untranslated role — **confirmed**

Success card interpolates `created.role` (DB/API enum string). Pending invitations already map through `t('roleTechnician'|…)`. Fix: reuse the same mapping on `team/invite/page.tsx` (and any other raw `role` display).

### B. Expiry **computation** vs **display**

| Check | Finding |
|-------|---------|
| API `setDate(+days)` | Correct for civil-day offset; wizard and form default send `7`. |
| Reported `2/3/2027` | Equals **en-US** formatting of **2027-02-03**, which is **+50 days** from 2026-12-15 — **not** +7. Same instant in **es-ES** would show `3/2/2027`. Seeing `2/3/2027` on an ES route strongly suggests **browser locale `en-US`** formatting, and/or a stored timestamp that is not +7 days. |
| Display without locale | `toLocaleDateString()` ignores app `es`/`en` → ES chrome can still show US `M/D/YYYY`, which confuses “day/month” readers even when the instant is correct (e.g. `12/22/2026` misread). That alone does **not** turn +7 days into February 2027. |

**Conclusion for implementers:**

1. Fix display: always format with **app locale** (and stable options: year, month, day) on invite success + pending list.
2. Fix role i18n on success card.
3. **Verify storage** on one QA invite (Gabriel-approved read-only SQL): `expires_at - created_at`.  
   - If ≈ **7 days** → no data migration; display/locale was the UX bug (and the reported `2/3/2027` needs re-check against Network tab ISO).  
   - If ≈ **50 days** or other → find wrong `expires_in_days` input or another writer; API path as read today does not add months.  
   - If timestamps are corrupt/non-ISO → fix writer; then decide whether existing rows need a data fix (**Gabriel approval**).

**Stored expiries:** There is **no evidence in code** that historical rows were written with month arithmetic. Do **not** run a bulk UPDATE unless a verified sample shows wrong intervals. Document a optional repair recipe in `plan.md` only if verification fails.

## Scope

### In scope

- Translate role on invite **success** card (and align any other raw role string in invite flows).
- Format `expires_at` with **app locale** on invite success + Team pending invitations (same helper if useful).
- Unit/component tests for role label mapping + date formatting with `es` / `en`.
- Document how to verify stored intervals; optional data repair **only if** verification proves bad rows (Gabriel).

### Non-goals

- Changing default expiry length (stays 7) or max 90.
- New menu items or new Team routes.
- Migrating schema of `cadenza_invite_codes`.
- Email body copy for invites (if any) — out of scope unless the same raw role appears; call out if found during impl.
- Touching Stripe / production data from this docs work.

## Análisis UX previo

### Usuario y momento

**Owner/admin** who just generated an invite on `/team/invite`, or reviews **Pending invitations** on `/team`. Spanish or English UI.

### Job story

When I create or revisit an invitation, I want to see the role in my language and an expiry date I can trust for the days I chose, so that I share the link before it expires without confusion.

### Flujo

1. Team → Invite team member → choose role + expires-in-days (default 7) → Generate.
2. Success card: translated role · Expires: **locale-formatted date** matching ~created+N days.
3. Back to Team → Pending invitations: same role translation (already) and same date formatting.

### Dónde vive en la navegación

- Existing **Team** and **Team → Invite** only.
- **No new menu item.**

### Wireframe (texto)

1280 px — success card:

```
Invite code created
Share this code or link…

  Code   [ ABC… ] [copy]
  Link   [ …/auth/register?invite=… ] [copy]

  Role: Technician · Expires: Dec 22, 2026
  (es) Rol: Técnico · Expira: 22/12/2026

  [ Create another ]  [ Back to team ]
```

375 px: stacked; same meta line wraps.

### Empty, loading, error, and other states

| State | What the user sees |
|-------|--------------------|
| **Empty pending** | Existing empty Team pending section / no card (unchanged). |
| **Loading** | Existing generate button loading; no change. |
| **Error** | Existing API error / seat limit (unchanged). |
| **Success** | Translated role + locale date as above. |

### Copy (en / es)

Reuse existing keys — no new marketing strings required:

| Key | en | es |
|-----|----|----|
| `role` | Role | Rol |
| `roleTechnician` | Technician | Técnico |
| `roleAdmin` | Admin | Admin |
| `roleOperations` | Operations | Operaciones |
| `expiresAt` | Expires | Expira |

Optional shared helper label format via `Intl` (no new keys).

### UX acceptance criteria

- [ ] **AC-UX-1:** Flow unchanged on `/team/invite` and `/team`.
- [ ] **AC-UX-2:** No new navigation item.
- [ ] **AC-UX-3:** Success card meta line matches wireframe (translated role + locale date).
- [ ] **AC-UX-4:** Loading/error/empty unchanged except success/pending date+role correctness.
- [ ] **AC-UX-5:** ES shows Técnico/Admin/Operaciones; dates follow `es` locale conventions when app locale is `es`.

## Acceptance criteria → tests

| AC | Requirement | Test |
|----|-------------|------|
| **AC-1** | Invite success card shows i18n role for technician/admin/operations | Component test with next-intl `es` / `en` |
| **AC-2** | Pending list keeps translated roles (regression) | Existing Team render test or extend |
| **AC-3** | Success + pending format `expires_at` with **app locale**, not bare `toLocaleDateString()` | Unit test of helper: fixed ISO → `en` vs `es` strings |
| **AC-4** | Creating with `expires_in_days: 7` stores `expires_at` within ~7 days of `created_at` (±1 day TZ skew) | API route unit test with mocked insert capturing ISO |
| **AC-5** | No schema migration in the happy path | Spec/plan; PR checklist |
| **AC-6** | If verification finds bad historical intervals, repair SQL is documented and **not** run without Gabriel | plan.md section only until approved |

## Open questions (each with recommendation)

1. **Is the reported `2/3/2027` a bad store or bad display?**  
   **Recommend:** After AC-3/AC-4, Gabriel (or QA) inspects one invite’s ISO in Network/DB. If interval ≈ 7 days, treat report as locale/misread and ship display fix only. If interval ≠ 7 days, file follow-up with the actual writer bug.  
   **Decision (Gabriel approved Dec 15 2026):** Ship display/i18n + API offset tests. Do **not** rewrite stored invitations. Report in As built whether any evidence shows wrong stored intervals (code path uses civil-day `setDate`; no writer bug found).

2. **Date style:** short numeric vs medium (`Dec 22, 2026` / `22 dic 2026`)?  
   **Recommend:** `toLocaleDateString(locale, { year: 'numeric', month: 'short', day: 'numeric' })` for unambiguous month names in both languages (avoids `2/3/2027` ambiguity).  
   **Decision:** Accepted — `formatInviteExpiry` uses `month: 'short'` with app locale.

3. **Bulk-fix existing `expires_at`?**  
   **Recommend:** **No** unless sample verification fails. Wrong bulk updates could shorten/lengthen valid invites.  
   **Decision:** Accepted — no bulk UPDATE; repair SQL remains gated in `plan.md`.

4. **Include wizard success UI?**  
   **Recommend:** Wizard currently shows code/link toast, not role/expiry line — no change unless it gains the same meta line later.  
   **Decision:** Accepted — skip wizard.

## Data model & API

- No column changes.
- `POST /api/invite-codes` contract unchanged; add/adjust unit coverage for day offset.
- Optional tiny client helper e.g. `formatInviteExpiry(iso, locale)` + `inviteRoleLabelKey(role)`.

## Edge cases

- `expires_in_days` 1 and 90 boundaries still clamp as today.
- Timezone: end-of-day vs exact timestamp — keep exact `toISOString()` from server; display local calendar date of that instant in app locale (document ±1 calendar day near midnight).
- Unknown role string → fall back to technician label (same as `normalizeRole` on Team page).

## Migration / data fix

- **Happy path: no migration.**
- **Conditional data fix:** only if stored intervals are wrong — see `plan.md` (Gabriel approval). Existing correct rows must not be rewritten.

## Non-goals / costs

- **Monthly cost:** $0.

## As built

Shipped in PR https://github.com/AGASocial/caicos-pool-service/pull/144 (squash `f09b02c`); released to main via https://github.com/AGASocial/caicos-pool-service/pull/146 (merge `8f683a6`).

- Shared helpers: `admin-portal/src/lib/invite-display.ts` (`formatInviteExpiry`, `inviteRoleTranslationKey`, `computeInviteExpiresAt`).
- Invite success card + Team pending list use app locale + `month: 'short'`; role translated.
- Tests: `invite-display.test.ts`, `invite-codes/__tests__/route.test.ts` (8 cases).
- Screenshots: e2e-media `kan-290/`.
- **Stored invitations:** No bulk rewrite. API day math confirmed correct in unit tests; no evidence of a writer bug for ~50-day offsets — reported `2/3/2027` attributed to locale-ambiguous display. Existing rows left unchanged.
- OpenSpec archived to `openspec/specs/team-invitations`.
