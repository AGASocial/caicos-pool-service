# KAN-278 — Portal "Forgot password" and "Set new password" screens (+ shared auth callback for email links)

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-278 |
| **Related** | [KAN-161](https://agasocial.atlassian.net/browse/KAN-161) (branded bilingual Auth email templates, `supabase/templates/`); [KAN-279](https://agasocial.atlassian.net/browse/KAN-279) (hard-coded English "check your email" toast) |
| **Status** | Drafted — awaiting Gabriel's approval |
| **Branch** | `docs/kan-278-reset-password` (docs only) |

> Privacy: no customer or staff data in this file. This repo is public.
>
> No secrets here: env var **names** only.
>
> **No migrations.** Nothing in the database changes. Supabase Auth already stores users and recovery tokens.

## What exists today (inventory, 8 Dec 2026, `origin/develop` `eff00b0`)

| Area | Today |
|------|-------|
| **Portal login** | `/[locale]/auth/login` → `AuthForm type="login"`. Below the form there is only "Don't have an account? Sign up". **No "Forgot password" link.** |
| **Register** | `POST /api/auth/register` → `supabase.auth.signUp({ emailRedirectTo: \`${origin}/api/auth/callback?next=/${locale}\` })`. Success toast hard-coded English (KAN-279, `auth-form.tsx` ~L97), then login. |
| **Auth callback (server)** | `GET /api/auth/callback` handles `?code=` (`exchangeCodeForSession`, PKCE) and `?token_hash=&type=` (`verifyOtp`). On success it redirects to `next` (sanitized, default `/en`). On error it goes to `/en/auth/login?error=auth_callback_failed`. **It does not branch on `type`.** It never sees a URL **fragment** (`#access_token=…`), because browsers do not send fragments to the server. |
| **Auth callback (client)** | `/[locale]/auth/callback` only forwards the query string to `/api/auth/callback`. It does not read the fragment either. |
| **Root `/`** | The middleware sends any signed-out visitor whose path does not contain `/auth/` to `/{locale}/auth/login?redirectedFrom=…` (default locale `es`). Verified: `curl https://admin.cadenzaops.com/` → `307 /es/auth/login?redirectedFrom=%2F`. |
| **Recovery email** | Branded bilingual template `supabase/templates/reset-password.html` (KAN-161), sent through Resend. The button uses `{{ .ConfirmationURL }}`, so Supabase verifies the token on its own domain and then redirects to `redirect_to`, or to the **Site URL** if `redirect_to` is missing or not allowed. The Site URL is now `https://admin.cadenzaops.com`. |
| **Technician app** | Has `/(auth)/forgot-password`, which calls `resetPasswordForEmail(email, { redirectTo: Linking.createURL('/(auth)/login') })` with a `cadenza://` link. The in-app password change (`password-security.tsx`) needs the current password. |
| **Password rules** | Register form: zod min 8 / max 100. Technician app: min 8. `/api/user/password` (logged-in change): min 6. |
| **Rate limit** | In-app `checkRateLimit` on login and register: `RATE_LIMITS.auth` = 20 / 60 s per IP. Supabase also limits Auth emails (default 30/hour with custom SMTP) and per-user requests (a 60 s cooldown per address). |
| **i18n** | next-intl, locales `en`/`es`, flat keys in `messages/en.json` / `es.json`. `LanguageSwitcher` exists but is not mounted anywhere. |

### Observed problem (re-test, 8 Dec 2026)

The **signup confirmation** link verifies the token. It then lands on `https://admin.cadenzaops.com` with the session in the **URL fragment** (`#access_token=…&refresh_token=…&type=signup`), which is the **implicit flow**. The middleware on the root redirects to `/es/auth/login` before any page code runs. The browser keeps the fragment, but the login page never reads it, so the user is **not signed in**. A **recovery** link that falls back to the Site URL hits the same wall, and there is also no page where the user can set a new password.

Likely causes: the email links carry no `redirect_to` that the portal handles (the technician app sends a `cadenza://` link; Supabase falls back to the Site URL when a `redirect_to` is not in the allow-list), and the Supabase verify step returns implicit-flow tokens in the fragment.

## Análisis UX previo

### Usuario y momento

- An **owner or admin** of a pool company opens the portal on desktop or phone, cannot remember the password, and wants to get back in without contacting support.
- A **new owner** clicks "Confirm your email" in the signup email and expects to land **signed in** in the portal (onboarding), not on a login form.
- A **technician** who resets from the mobile app opens the email on the phone. If the link opens the web portal, that portal page must also work for them.

### Job story

When I forget my password, I want to ask for a reset link from the login page and choose a new password from that link, so that I can get back into Cadenza by myself. When I confirm my signup email, I want to arrive signed in.

### Flujo

**A. Forgot password (portal)**
1. Login `/[locale]/auth/login` → click **"Forgot password?"** (under the password field) → `/[locale]/auth/forgot-password`.
2. Enter email → **Send reset link**.
3. Neutral confirmation, the same whether or not the account exists: "If an account exists for this email, we sent a link to reset your password. Check your inbox and spam folder." [Resend link] (enabled after 60 s) · [Back to sign in].
4. The email (branded, bilingual, KAN-161) → click **Reset password**.
5. Supabase verifies → lands on the portal's shared auth callback → the recovery session is created → redirect to `/[locale]/auth/reset-password`.

**B. Set new password (from the email link)**
1. `/[locale]/auth/reset-password` shows "Set a new password", with **New password** and **Confirm new password**, a show/hide toggle, and the rule "At least 8 characters".
2. **Save new password** → success: "Your password was updated." → sign out the recovery session → `/[locale]/auth/login?reset=success` shows the banner "Password updated. Sign in with your new password."
3. Expired / used / invalid link → "This link has expired or was already used." [Send a new link] → forgot-password.

**C. Signup confirmation (from the email link)**
1. Click **Confirm email** → shared auth callback → the session is created → redirect to `/[locale]/onboarding` (new owner picks a plan) or `/[locale]/dashboard` if onboarding is already done.
2. Expired / used link → login with "This confirmation link has expired or was already used." and, if needed, a way to sign in again (signing in after confirming works).

### Dónde vive en la navegación

- **"Forgot password?"** is a text link on the existing login form, right-aligned under the password field. **No new menu item.**
- New public auth routes, next to the existing `/auth/login` and `/auth/register`, using the same layout (AuthHero left, form card right on desktop; card over the hero on mobile):
  - `/[locale]/auth/forgot-password`
  - `/[locale]/auth/reset-password`
  - shared callback: the existing `/[locale]/auth/callback` (client) + `/api/auth/callback` (server) get the new logic (ADR-002).

### Wireframe (texto)

**Login, 1280 px** (only change: the "Forgot password?" link)

```
┌───────────────────────────────┬──────────────────────────────────────┐
│                               │            Cadenza                   │
│         AuthHero              │            Welcome back              │
│     (photo + quote)           │  Email                               │
│                               │  [ name@example.com             ]    │
│                               │  Password          Forgot password?  │
│                               │  [ ••••••••                       ]  │
│                               │  [            Sign In             ]  │
│                               │  Don't have an account? Sign up      │
└───────────────────────────────┴──────────────────────────────────────┘
```

**Forgot password, 1280 px**

```
┌───────────────────────────────┬──────────────────────────────────────┐
│                               │  Forgot your password?               │
│         AuthHero              │  Enter your account email and we'll  │
│                               │  send a link to reset your password. │
│                               │  Email                               │
│                               │  [ name@example.com             ]    │
│                               │  [        Send reset link         ]  │
│                               │  ← Back to sign in                   │
└───────────────────────────────┴──────────────────────────────────────┘

After submit (same card):
┌──────────────────────────────────────┐
│  ✉ Check your email                  │
│  If an account exists for this       │
│  email, we sent a link to reset      │
│  your password. Check your inbox     │
│  and spam folder.                    │
│  [ Resend link (60 s) ]              │
│  ← Back to sign in                   │
└──────────────────────────────────────┘
```

**Set new password, 1280 px**

```
┌───────────────────────────────┬──────────────────────────────────────┐
│                               │  Set a new password                  │
│         AuthHero              │  New password                        │
│                               │  [ ••••••••                     👁 ] │
│                               │  At least 8 characters               │
│                               │  Confirm new password                │
│                               │  [ ••••••••                     👁 ] │
│                               │  [       Save new password        ]  │
└───────────────────────────────┴──────────────────────────────────────┘

Expired link (same card):
┌──────────────────────────────────────┐
│  ⚠ This link has expired or was      │
│    already used.                     │
│  [       Send a new link          ]  │
│  ← Back to sign in                   │
└──────────────────────────────────────┘
```

**Shared callback, all sizes** (brief, no form)

```
┌──────────────────────────────────────┐
│            (spinner)                 │
│      Signing you in…                 │
└──────────────────────────────────────┘
```

**375 px**: the AuthHero becomes the background and the form sits in a card with backdrop blur (same as login today). Fields and buttons are full width, stacked. "Forgot password?" stays on the same line as the "Password" label, right-aligned. The show/hide toggle is inside the input, 44×44 px touch target. No horizontal overflow.

### Estados: vacío / carga / error / enlace vencido / éxito

| State | Forgot password | Set new password | Shared callback (signup / recovery) |
|-------|-----------------|------------------|-------------------------------------|
| **Empty** | Email field empty; the button is enabled and validates on submit ("Enter your email"). | Both fields empty; validates on submit. | — |
| **Loading** | Button spinner + "Sending…", inputs disabled. | Button spinner + "Saving…". | Spinner + "Signing you in…". |
| **Invalid input** | "Please enter a valid email address". | "< 8 characters": "Password must be at least 8 characters". Mismatch: "Passwords don't match". Same as current password: "Choose a password different from your current one." | — |
| **Error (network / 5xx)** | "We couldn't send the link right now. Try again in a few minutes." Form stays filled. | Same generic message; form stays filled. | → login with a generic error. |
| **Rate limited** | Same **neutral** confirmation as success (never reveals throttling per address). Only an IP-level 429 from our route shows "Too many attempts. Try again in a minute." | — | — |
| **Expired / used link** | — | "This link has expired or was already used." [Send a new link]. | signup: → login `?error=link_expired`, message "This confirmation link has expired or was already used." |
| **Opened without a link / direct visit** | Form. | No recovery session → same expired-link card. | No token → login. |
| **Success** | Neutral "Check your email" card. | "Your password was updated." → login with the success banner. | signup → onboarding/dashboard signed in; recovery → set-new-password. |

### Copy (en / es)

| Key | en | es |
|-----|----|----|
| `forgotPasswordLink` | Forgot password? | ¿Olvidaste tu contraseña? |
| `forgotPasswordTitle` | Forgot your password? | ¿Olvidaste tu contraseña? |
| `forgotPasswordSubtitle` | Enter your account email and we'll send a link to reset your password. | Ingresa el correo de tu cuenta y te enviaremos un enlace para restablecer tu contraseña. |
| `sendResetLink` | Send reset link | Enviar enlace |
| `resetEmailSentTitle` | Check your email | Revisa tu correo |
| `resetEmailSentBody` | If an account exists for this email, we sent a link to reset your password. Check your inbox and spam folder. | Si existe una cuenta con este correo, te enviamos un enlace para restablecer tu contraseña. Revisa tu bandeja de entrada y la carpeta de spam. |
| `resendLink` | Resend link | Reenviar enlace |
| `resendLinkIn` | Resend link in {seconds} s | Reenviar enlace en {seconds} s |
| `backToSignIn` | Back to sign in | Volver a iniciar sesión |
| `setNewPasswordTitle` | Set a new password | Crea una nueva contraseña |
| `newPassword` | New password | Nueva contraseña |
| `confirmNewPassword` | Confirm new password | Confirma la nueva contraseña |
| `passwordRuleMin8` | At least 8 characters | Al menos 8 caracteres |
| `passwordsDontMatch` | Passwords don't match | Las contraseñas no coinciden |
| `passwordSameAsOld` | Choose a password different from your current one. | Elige una contraseña distinta a la actual. |
| `saveNewPassword` | Save new password | Guardar nueva contraseña |
| `passwordUpdated` | Your password was updated. | Tu contraseña se actualizó. |
| `passwordUpdatedSignIn` | Password updated. Sign in with your new password. | Contraseña actualizada. Inicia sesión con tu nueva contraseña. |
| `resetLinkExpired` | This link has expired or was already used. | Este enlace venció o ya fue usado. |
| `confirmLinkExpired` | This confirmation link has expired or was already used. | Este enlace de confirmación venció o ya fue usado. |
| `sendNewLink` | Send a new link | Enviar un nuevo enlace |
| `authCallbackLoading` | Signing you in… | Iniciando sesión… |
| `tooManyAttempts` | Too many attempts. Try again in a minute. | Demasiados intentos. Intenta de nuevo en un minuto. |

### ¿Lo puede hacer el agente de operaciones?

No. Password reset is an unauthenticated, self-service flow. Out of scope.

### Criterios UX

- **AC-UX-1 — Where it lives.** "Forgot password?" is a link on the login form under the password field. There are no new menu items. The new routes sit under the existing `/[locale]/auth/` group and reuse the login layout (AuthHero + card).
- **AC-UX-2 — Flow.** Login → Forgot password → neutral confirmation → email → callback → Set new password → login with success banner. Signup email → callback → signed in → onboarding.
- **AC-UX-3 — States.** Empty, loading, invalid input, error, rate limited, expired/used link, direct visit without a session, and success are all covered as in the table, in both languages.
- **AC-UX-4 — Layout.** 1280 and 375 as in the wireframes. No horizontal overflow at 375. Touch targets ≥ 44 px. Labels tied to inputs, errors announced (`aria-live`), visible focus ring.
- **AC-UX-5 — i18n.** Every new string is a next-intl key with en/es parity. No hard-coded English on the new screens.

## Problem

Office users (owners/admins) have no self-service password reset in the portal: only the technician app can request a reset email. Even when a reset or signup-confirmation link is clicked, the portal has nowhere to receive the session. Supabase returns implicit-flow tokens in the URL fragment on the Site URL root, and the middleware redirects to login before anything reads them. Result: the user is not signed in, and cannot set a new password.

## Scope

### In scope
1. **"Forgot password?"** link on the portal login form.
2. **Forgot password screen** `/[locale]/auth/forgot-password`: email → `resetPasswordForEmail` → neutral confirmation, with resend after 60 s.
3. **Set new password screen** `/[locale]/auth/reset-password`: new + confirm, rules, `updateUser({ password })`, success → login.
4. **Shared auth callback** for email links, handling **`type=signup`** (session → onboarding) and **`type=recovery`** (session → set-new-password), for both the fragment (implicit) and `token_hash` / `code` (query) formats.
5. EN/ES i18n for all new strings.
6. **Email templates / redirect allow-list:** say what must change (ADR-002). Any Dashboard change is done by Gabriel, with his OK.

### Non-goals
- KAN-279 (hard-coded English register toast). Related because it is in the same `auth-form.tsx`; it stays in its own ticket unless Gabriel wants it bundled (question 6).
- SMTP or Resend changes.
- Changing the technician app (see "Technician mobile app" below).
- Password change while logged in (`/api/user/password`).
- Database changes (**no migration**).

## Requirements

1. **Neutral response.** The forgot-password screen shows the same confirmation for known, unknown, and throttled addresses. Supabase errors other than rate limits are logged server-side only.
2. **Server route for the request.** `POST /api/auth/forgot-password` calls `resetPasswordForEmail(email, { redirectTo })`, so it can apply the in-app IP rate limit (20 / 60 s) and keep the `redirectTo` construction on the server.
3. **`redirectTo`.** `https://admin.cadenzaops.com/auth/callback?type=recovery&locale={locale}` in production; the request origin locally. The locale comes from the page the user used (or `NEXT_LOCALE`).
4. **Recovery session.** The session created by the link is used only to set the new password. After success, `signOut()` and go to login (question 3).
5. **Password rules.** Min 8, max 100 (same as register), confirmation must match. Supabase errors (`same_password`, `weak_password`) map to translated messages.
6. **Open redirect safety.** `next` / locale params are sanitized (existing `sanitizeNextPath`; locale ∈ {en, es}).
7. **Tokens never logged.** No access/refresh tokens or token hashes in logs or analytics. After reading the fragment, the client removes it from the address bar (`history.replaceState`).

## Acceptance criteria

- **AC-1:** The login page shows **"Forgot password?"** (en) / **"¿Olvidaste tu contraseña?"** (es), right-aligned under the password field, linking to `/{locale}/auth/forgot-password`.
- **AC-2:** Submitting a valid email on Forgot password calls `POST /api/auth/forgot-password`, which calls `resetPasswordForEmail` with `redirectTo = {origin}/auth/callback?type=recovery&locale={locale}`. The screen then shows the neutral "Check your email" confirmation.
- **AC-3:** The confirmation is identical for an existing and a non-existing email, and for Supabase `over_email_send_rate_limit` / 60 s per-user cooldown. Only invalid email format and our IP-level 429 show an error.
- **AC-4:** "Resend link" is disabled for 60 s with a countdown, then enabled.
- **AC-5:** A valid **recovery** link that lands on the shared callback (fragment `#access_token…&type=recovery`, or `?token_hash=…&type=recovery`, or `?code=`) creates the session and redirects to `/{locale}/auth/reset-password`.
- **AC-6:** A valid **signup confirmation** link (`type=signup`, fragment or `token_hash`) creates the session and redirects to `/{locale}/onboarding` (or `/{locale}/dashboard` if onboarding is complete), **signed in**. Today it lands on `/es/auth/login` signed out.
- **AC-7:** On Set new password, a valid new password (≥ 8, matches confirmation) updates the password. The user sees success, the recovery session is signed out, and the login page shows "Password updated. Sign in with your new password." The user can sign in with the new password and not with the old one.
- **AC-8:** Password < 8 characters, mismatch, or same as the current password → translated inline error, no update.
- **AC-9:** Expired, used, or tampered link (Supabase `error=access_denied&error_code=otp_expired` in the fragment or query), or visiting Set new password without a recovery session → "This link has expired or was already used." + [Send a new link]. Signup: login with "This confirmation link has expired…".
- **AC-10:** The callback removes tokens from the URL after reading them, and never logs them. `next`/locale are sanitized (no open redirect).
- **AC-11:** Existing login, register, Google/Apple sign-in and OAuth callback keep working (no regression). The existing `e2e/auth.spec.ts` passes.
- **AC-12:** EN/ES parity: every new key exists in `messages/en.json` and `messages/es.json`; the screens render correctly in both locales.
- **AC-13:** 375 px: no horizontal overflow on login (with link), forgot-password, set-new-password, and the expired-link state. Screenshots at 1280 and 375.
- **AC-14:** E2E runs locally against **Development** with throwaway QA users (`qa-…@cadenzaops.com`). Reset links are generated with the admin API (`auth.admin.generateLink({ type: 'recovery' | 'signup' })`), so no real inbox is needed and no real user is touched.

## Data model & migration

**No migrations. No database changes.** Supabase Auth manages users, sessions and recovery tokens. No new tables, columns or RLS.

## Supabase Dashboard settings (Gabriel, only with his OK)

| Setting | Needed value | Why |
|---------|--------------|-----|
| Redirect URLs allow-list | `https://admin.cadenzaops.com/auth/callback`, `https://admin.cadenzaops.com/*/auth/callback`, `http://localhost:*/auth/callback` (plus the existing `cadenza://` for the technician app) | So `redirectTo` is honored instead of falling back to the Site URL. |
| Email templates (Reset password, Confirm signup) | Option A (recommended): keep `{{ .ConfirmationURL }}` and fix only the allow-list + callback. Option B: change the button to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery` (and `type=signup`). | See ADR-002. |

## Costs

- **Supabase Auth / Resend:** reset and confirmation emails already exist; no new email types. Volume is tiny. **$0.**
- **Vercel:** two small pages and one small API route. **$0.**
- **Database:** none. **$0.**
- **Total: $0/month.**

## Rollback

Revert the product PR. The login page goes back to having no link; the email links behave as today. If Dashboard settings were changed (allow-list / templates), restore the previous values (screenshot before changing). No data to restore.

## Edge cases

- **Email opened on another device/browser.** With PKCE the `code` can only be exchanged in the browser that requested the reset (it holds the code verifier), so it fails. `token_hash` and implicit fragments work anywhere. This is a reason against PKCE (ADR-002).
- **Email security scanners** (Outlook Safe Links, etc.) may pre-open links and consume one-time tokens. Keep the link as a button click. If this shows up, consider a "Continue" interstitial on the callback before verifying.
- **User already signed in** as someone else and opens a recovery link: the recovery session replaces the current one. After saving, sign out and go to login.
- **OAuth-only accounts** (Google/Apple): Supabase still sends a reset email if the address exists. Setting a password adds password sign-in. Neutral message either way.
- **Locale:** if the email link has no locale, use the `NEXT_LOCALE` cookie, else default `es`.
- **Technician app deep link** (`cadenza://`): if the technician app is installed and the allow-list has `cadenza://`, its own links open the app. The portal does not change that.

## Technician mobile app

- **Nothing required for KAN-278.** The app already has a "Forgot password" request screen.
- **Gap to flag:** the app has no screen to **set** a new password from the email link, and no `PASSWORD_RECOVERY` handling. If its `redirectTo` (`cadenza://…`) is not allowed, Supabase falls back to the Site URL, and after this ticket the technician lands on the **portal** set-new-password page in the browser, which works. So technicians are covered through the portal.
- **Recommendation:** a follow-up ticket only if we want an in-app "set new password" screen (deep link → recovery session → `updateUser`). Not part of KAN-278.

## Recomendaciones y preguntas para Gabriel

1. **Shared callback: handle the fragment on the client, or switch to PKCE / `token_hash`?**
   **Recommendation:** **Client-side fragment handling on the existing `/[locale]/auth/callback`**, plus the server `token_hash`/`code` handling that already exists in `/api/auth/callback`. No template change needed, and it works across devices. Avoid PKCE for email links (fails when the email is opened on another device). Details in ADR-002.
2. **Change the email templates?**
   **Recommendation:** **No change now.** Keep `{{ .ConfirmationURL }}`. Only make sure the Supabase **Redirect URLs** allow-list contains the portal callback (`https://admin.cadenzaops.com/auth/callback*`), so Supabase sends the user there instead of the root. Option B (`token_hash` links straight to the portal) is a later hardening if scanners or fragment issues appear.
3. **After setting the new password: stay signed in, or sign out and go to login?**
   **Recommendation:** **Sign out and go to login** with "Password updated. Sign in with your new password." It is clearer and avoids leaving a recovery session open.
4. **Password rules?**
   **Recommendation:** min **8** / max 100, same as register, plus confirmation. Optionally align `/api/user/password` (min 6) later.
5. **Neutral message even when rate limited?**
   **Recommendation:** **Yes**, to avoid revealing accounts. Only our own IP-level limit shows "Too many attempts".
6. **Bundle KAN-279 (English register toast) in the same PR?**
   **Recommendation:** Keep it separate unless you prefer one PR. It is one string in the same file, so bundling is trivial and low risk.
7. **Add a language switcher on the auth pages?**
   **Recommendation:** Not in this ticket. The locale comes from the URL (`/en`, `/es`) and the email link carries `locale`.

## AC → test traceability

| AC | Tests |
|----|-------|
| AC-1 | Component test `auth-form` (login shows link, href `/{locale}/auth/forgot-password`); Playwright: login → click link (en, es) |
| AC-2 | Jest `POST /api/auth/forgot-password` (`resetPasswordForEmail` called with `redirectTo` incl. `type=recovery&locale`); Playwright (a) submit → neutral confirmation |
| AC-3 | Jest route: unknown email / rate-limit error → 200 neutral body |
| AC-4 | Component test resend countdown (fake timers) |
| AC-5 | Jest callback client: fragment `type=recovery` → `setSession` → `/reset-password`; Jest `/api/auth/callback`: `token_hash` + `type=recovery` → reset-password. Playwright (b): admin `generateLink('recovery')` → open link → set-new-password |
| AC-6 | Jest callback: fragment `type=signup` → onboarding; Jest route `type=signup`. Playwright (c): admin `generateLink('signup')` → signed in on onboarding |
| AC-7 | Jest reset form submit → `updateUser` → `signOut` → login `?reset=success`. Playwright (d): set password → login banner → login with new password OK, old password fails |
| AC-8 | Component test validation (short, mismatch); Jest mapping `same_password` → message |
| AC-9 | Jest callback parses `#error=access_denied&error_code=otp_expired` → expired card / login message. Playwright (e): reused link → expired state |
| AC-10 | Jest: `history.replaceState` clears hash; `sanitizeNextPath` rejects `//evil.com` |
| AC-11 | Existing `e2e/auth.spec.ts` |
| AC-12 | i18n parity test (keys en == es) |
| AC-13 | Playwright screenshots 375/1280, `scrollWidth <= clientWidth` |
| AC-14 | E2E config targets Development; QA users cleaned up |
| AC-UX-1…5 | Navigation test, state screenshots, i18n parity, web-design-guidelines before the UI PR |

## As built

_(empty — spec stage)_
