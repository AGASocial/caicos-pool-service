# KAN-281 — Guided onboarding wizard after trial checkout

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-281 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | [KAN-272](https://agasocial.atlassian.net/browse/KAN-272) (30-day trial); [KAN-278](https://agasocial.atlassian.net/browse/KAN-278) / [KAN-280](https://agasocial.atlassian.net/browse/KAN-280) (signup → `/onboarding`); existing stub `/wizard` |
| **Status** | Approved by Gabriel 14 Dec 2026 7:35 PM — implementing |
| **PR** | _(none yet — docs branch only)_ |

> Privacy: no customer or staff data. Use "QA tenant" in examples — never real emails, Stripe IDs, or company names.
> No secrets: env var **names** only. This branch adds **no app code, no migrations, no DB writes**.

## What exists today (inventory)

| Piece | Today | Gap |
|-------|-------|-----|
| **Signup `next=`** | Company register `emailRedirectTo` → `/{locale}/onboarding` (`admin-portal/src/app/api/auth/register/route.ts`). Auth callback `destinationForType` sends signup-like types to `/{locale}/onboarding` (`admin-portal/src/lib/auth-callback.ts`). Invite join stays `/{locale}`. | OK for plan picker; not a company-profile step. |
| **Plan picker** | `admin-portal/src/app/[locale]/(dashboard)/onboarding/page.tsx` — Free / Standard / Pro. Paid → `POST /api/billing/checkout` with `mode: 'onboarding'`. Free → `POST /api/billing/subscriptions/free` then **`/dashboard`**. | Free path also skips setup wizard. |
| **Checkout success** | `checkout/route.ts` success URL: `/{locale}/onboarding/success?session_id={CHECKOUT_SESSION_ID}`. Page verifies sub then **Continue → `/dashboard`** (`onboarding/success/page.tsx`). | Empty dashboard; no company / tech / customer / route steps. |
| **Stub wizard** | `admin-portal/src/app/[locale]/(dashboard)/wizard/page.tsx` — welcome / overview / final copy only. `POST /api/wizard/complete` is a no-op success (`api/wizard/complete/route.ts`). | Not wired from checkout; collects no Cadenza data. |
| **Company row** | `handle_new_user` inserts `cadenza_companies (name)` from signup `company_name` metadata. Schema (`docs/schema.sql`): `name`, `logo_url`, `phone`, `email`, `address` — **no `city`, no `timezone`**. | No admin API/UI to PATCH company phone/address today (no `/api/companies`). |
| **Invite tech** | `admin-portal/src/app/[locale]/(dashboard)/team/invite/page.tsx` → `POST /api/invite-codes` (role + expiry; copy link). | Reuse for wizard step 2. |
| **First customer/pool** | `admin-portal/src/components/properties/PropertyForm.tsx` → `POST /api/properties` (name, address, city, state, zip, …). | Reuse for step 3. |
| **First route** | `routes/new/page.tsx` creates route (`name`, `technician_id`). Weekday + property live on route detail / `cadenza_route_stops.day_of_week` (`routes/[id]/page.tsx`). | Wizard step 4 must create route **and** assign the new property with a weekday (reuse stop schedule UI/API). |
| **Dashboard card** | No "Complete your setup" / "Completa tu configuración" card. Counts helper: `fetchCompanyCounts` in `admin-portal/src/lib/company-counts.ts`. | Need derived progress + card on Hoy. |
| **Menu** | Wizard must **not** add a sidebar item (KAN-213 / project rule). | Entry only from success redirect + dashboard card CTA. |

## Problem

After Stripe Checkout (trial), the owner lands on `/onboarding/success` and then an empty dashboard. There is no guided path to confirm the company, invite a technician, add the first pool, or put that pool on a route/weekday. Signup already creates the company **name** only.

## Scope

### In scope

- Redirect post-checkout (and recommended Free start) into a **skippable 4-step setup wizard**.
- Persist progress by **deriving** from existing tables (no `onboarding_progress` column/table).
- Dashboard card "Complete your setup" / "Completa tu configuración" until all steps are done (or product rules say hide — see open questions).
- Reuse existing create flows (invite, PropertyForm, routes + stops).
- EN/ES copy; no new admin menu item.
- Existing companies with operational data must not be forced through the full wizard.

### Non-goals

- Applying any migration from this docs branch.
- Changing Stripe Checkout, trial length, or billing plans.
- Mobile technician-app onboarding.
- Ops-agent automation of setup (later).

## Análisis UX previo

Required before implementation. Gabriel must approve this section (and the rest of the spec) before coding.

### Usuario y momento

The **owner** (or admin) who just finished plan selection / Stripe Checkout. First minutes in Cadenza — they have a company name from signup and an empty ops graph. Not for technicians.

### Job story

When I finish choosing a plan, I want a short guided setup I can skip, so that I can invite a tech, add my first pool, and put it on a weekday route without hunting the sidebar — and still reach the dashboard if I skip.

### Flujo

1. Signup → email confirm → `/{locale}/onboarding` (plan picker) — unchanged.
2. Paid trial Checkout → `/{locale}/onboarding/success` verifies subscription → primary CTA **Continue setup** → setup wizard step 1 (not bare `/dashboard`).
3. **Step 1 — Company:** confirm name (from `cadenza_companies.name`); collect **phone** (and optionally address). City/timezone: see ADR / open questions (no columns today).
4. **Step 2 — Technicians:** add ≥1 invite via existing invite-codes flow; show copy link / share hint for the app.
5. **Step 3 — First customer/pool:** PropertyForm fields (at least name + address; city on the **property**).
6. **Step 4 — First route:** pick technician + weekday; attach the new property as a stop (reuse route + stop APIs).
7. Each step has **Skip** / **Omitir** → next step. Final step **Go to dashboard** / **Ir al panel**.
8. Unfinished derived steps → Hoy card with progress (e.g. 2/4) and **Continue** → wizard at first incomplete step.
9. When all four derived steps are complete → card disappears.

### Dónde vive en la navegación

- **No new sidebar item.** Do not add "Setup" / "Onboarding" / "Wizard" to `Navigation` / admin menu.
- Routes: either replace/extend existing `/wizard` **or** use `/{locale}/onboarding/setup` (implementation choice in `plan.md`). Keep `/onboarding` as plan picker; keep `/onboarding/success` as verification gate.
- Dashboard card: region on **Hoy** (`/dashboard`, `DashboardClient`) for office roles only — same audience as Live Status Board.

### Wireframe (texto)

1280 px — wizard step:

```
Setup · Paso 2 de 4                    [Omitir]
────────────────────────────────────────────────
Invite your first technician
Reuse invite form fields (role = technician)

  Role: Technician
  Expires: 7 days
  [ Create invite ]

  (after create) Code · Copy link · App install hint

[ Atrás ]                         [ Continuar ]
```

Hoy card (incomplete):

```
┌ Completa tu configuración · 2/4 ─────────────────┐
│ ☐ Company phone   ☑ Technician   ☐ Customer   ☐ Route │
│ [ Continuar configuración ]                        │
└────────────────────────────────────────────────────┘
```

375 px: single column; primary/skip full width; progress dots or "Step n of 4".

### Estados: vacío / carga / error

| State | What the user sees |
|-------|--------------------|
| **Loading** | Skeleton/spinner on success verify and on each wizard step while company/counts load. |
| **Empty (step)** | Empty form defaults; company name prefilled; tech list empty until invite exists. |
| **Error** | Inline/toast from existing APIs (invite limit, property validation, route create); stay on step. |
| **Skip** | Advances without writing; card still lists that step as incomplete. |
| **Already complete** | Opening wizard with all steps done → redirect dashboard; no card. |
| **Existing company with data** | No forced wizard; see AC-8 / open question (grandfather). |

### Copy (en / es)

| Key | en | es |
|-----|----|----|
| `setupWizardTitle` | Complete your setup | Completa tu configuración |
| `setupStepCompany` | Your company | Tu empresa |
| `setupStepTechnicians` | Technicians | Técnicos |
| `setupStepCustomer` | First customer / pool | Primer cliente / alberca |
| `setupStepRoute` | First route | Primera ruta |
| `setupSkip` | Skip for now | Omitir por ahora |
| `setupContinue` | Continue | Continuar |
| `setupGoDashboard` | Go to dashboard | Ir al panel |
| `setupCardCta` | Continue setup | Continuar configuración |
| `setupSuccessContinue` | Continue setup | Continuar configuración |
| `setupInviteHint` | Share the invite so they can open the technician app. | Comparte la invitación para que abran la app de técnico. |

### Criterios UX

- [ ] **AC-UX-1:** Navigation placement matches this section. **No new menu item.**
- [ ] **AC-UX-2:** Empty, loading, error, and skip states are specified and implemented.
- [ ] **AC-UX-3:** Layout works at 375, 768, and 1280 px.
- [ ] **AC-UX-4:** WCAG AA and full keyboard use (focus visible, labels, no traps).
- [ ] **AC-UX-5:** en/es copy defined; skip is non-destructive; no bulk/money destructives in this flow.

## Requirements

1. After successful onboarding Checkout, primary path is the setup wizard (not empty dashboard).
2. Four skippable steps: company, technicians (≥1 invite sent), first property, first route with property + weekday + technician.
3. Progress derived per company from live data (see Data model). No `onboarding_progress` persistence.
4. Hoy card while any step incomplete (subject to grandfather rules).
5. Reuse existing forms/APIs; add a thin company PATCH only if missing (phone/address on `cadenza_companies`).
6. EN/ES; office roles only.

## Acceptance criteria

| AC | Requirement | Test |
|----|-------------|------|
| **AC-1** | `onboarding/success` primary CTA navigates to setup wizard (not `/dashboard` alone) | unit/component or e2e on success page |
| **AC-2** | Wizard steps 1–4 are skippable; skip does not write required data for that step | component/e2e |
| **AC-3** | Step 2 creates invite via `POST /api/invite-codes` (same as `/team/invite`) | API/e2e |
| **AC-4** | Step 3 creates property via PropertyForm / `POST /api/properties` | e2e/unit |
| **AC-5** | Step 4 assigns property to a technician route with `day_of_week` (route + stop) | e2e/unit |
| **AC-6** | Progress API/helper: company phone set; ≥1 technician profile **or** unused invite created in-session; ≥1 property; ≥1 route with ≥1 stop (or route.day_of_week + property link — match implementation) | unit on pure helper |
| **AC-7** | Hoy shows setup card iff any step incomplete (and grandfather allows); hidden when all complete; EN/ES | component test |
| **AC-8** | Existing companies that already have technicians **or** properties **or** routes are not auto-redirected into the wizard from login/dashboard | unit/e2e |
| **AC-9** | No new admin sidebar item | navigation snapshot / manual |
| **AC-10** | **No migration** for progress; company city/timezone either deferred or separate Gabriel-approved migration (see decisions) | plan/decisions review |
| **AC-UX-1…5** | See Análisis UX previo | web-design-guidelines + manual |

## Data model & API

### Derive progress (recommended — no migration)

| Step | Done when |
|------|-----------|
| Company | `cadenza_companies.phone` IS NOT NULL AND trim ≠ '' (name already from signup) |
| Technicians | Count of `cadenza_profiles` with `role = 'technician'` and `company_id` ≥ 1 **or** at least one invite created during wizard (product choice: prefer **active technician profile**; invite-only may still show step incomplete until join — see open question) |
| Customer | `cadenza_properties` count ≥ 1 (`is_deleted` false if column used) |
| Route | `cadenza_routes` count ≥ 1 with the first property linked via `cadenza_route_stops` (and a `day_of_week` on stop or route) |

Reuse `fetchCompanyCounts` patterns (`admin-portal/src/lib/company-counts.ts`); refine technician count to role filter.

### Company city / timezone

**Not in schema today.** Options in `decisions.md`. Recommendation: **no migration** for v1 — collect city on the property (step 3); timezone stays app default (`America/Chicago` used by live board / QA docs) until a later ticket adds `cadenza_companies.timezone`.

If Gabriel insists on company city + timezone in step 1 → **REQUIERE APROBACIÓN DE GABRIEL (BD compartida)** (SQL in `plan.md`).

### APIs to add/extend (implementation)

- `GET` setup-progress (or include in `GET /api/dashboard`) — derived flags only.
- `PATCH` company profile (phone, address, name confirm) — new thin route if none exists.
- Existing: invite-codes, properties, routes, route stops.

## Edge cases

- Webhook slow on success page: keep verify wait; still offer Continue setup.
- User completes steps out of band (sidebar) → derived progress updates; card shrinks.
- Technician limit on Free during invite → existing `TECHNICIAN_LIMIT_REACHED` messaging.
- Read-only / paused trial → billing rules unchanged; setup writes still subject to `company-access`.
- Invitee signup must not enter company setup wizard as a new company (invite path `next=/{locale}`).

## Open questions (with recommendations) — APPLIED

1. **City + timezone on company step without columns?**  
   **Rec:** Defer; phone + name confirm only; city on property; no migration.

2. **Technician step "done" = invite created vs technician joined?**  
   **Rec:** Count `role = 'technician'` profiles ≥ 1 for "done"; wizard can still create the invite and mark UI success, but Hoy card stays until someone joins (or count invite with `used_at` null created after signup — weaker). Prefer profile count.

3. **Free plan after `/onboarding` — same wizard?**  
   **Rec:** Yes — after free subscribe, route to wizard (parity with paid success).

4. **Grandfather existing companies?**  
   **Rec:** Auto-redirect wizard **only** from `onboarding/success` (and Free post-subscribe). Hoy card only if company has **zero** properties **and** zero technician profiles (brand-new empty ops). Companies that already operate never see the card for missing phone alone.

5. **Replace `/wizard` stub or new path?**  
   **Rec:** Replace/repurpose `/wizard` content for the 4 steps; keep URL stable; do not menu-link it.

## As built

- **What shipped:** Derived setup progress (`setup-progress.ts` + `GET /api/setup-progress`) with **no migration**; 4-step `/wizard` (company phone, invite tech via existing invite flow, property, route); `SetupProgressCard` on Hoy for empty companies only; post-checkout / Free → `/wizard`; EN/ES copy; unit tests per AC; e2e skeleton `e2e/setup-wizard.spec.ts`.
- **PR:** https://github.com/AGASocial/caicos-pool-service/pull/138 (squash `bf64397` on develop)
- **Release:** https://github.com/AGASocial/caicos-pool-service/pull/141 (merge `bc19c6a` on main)
- **Video:** https://github.com/AGASocial/caicos-pool-service/raw/e2e-media/kan-281/kan-281-setup-wizard-demo.webm (demo; live QA video blocked — no local `QA_ADMIN_PASSWORD`)
- **Migration:** **Not required** (progress derived). Not blocked.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-281
- **Delta vs plan:** Open questions applied as recommended (defer city/timezone; tech done = profile count; Free same wizard; grandfather empty-ops only; repurpose `/wizard`).
