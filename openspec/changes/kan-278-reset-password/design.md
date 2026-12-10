# Design: KAN-278

Jira: https://agasocial.atlassian.net/browse/KAN-278

> Privacy: no customer or staff data in this file. This repo is public. No secrets: env var **names** only.
> **No migrations.** Supabase Auth already stores users and recovery tokens.

## Context: what exists today (inventory, 8 Dec 2026, `origin/develop` `eff00b0`)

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

## UX analysis

### User and moment

- An **owner or admin** of a pool company opens the portal on desktop or phone, cannot remember the password, and wants to get back in without contacting support.
- A **new owner** clicks "Confirm your email" in the signup email and expects to land **signed in** in the portal (onboarding), not on a login form.
- A **technician** who resets from the mobile app opens the email on the phone. If the link opens the web portal, that portal page must also work for them.

### Job story

When I forget my password, I want to ask for a reset link from the login page and choose a new password from that link, so that I can get back into Cadenza by myself. When I confirm my signup email, I want to arrive signed in.

### Flow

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

### Where it lives in navigation

- **"Forgot password?"** is a text link on the existing login form, right-aligned under the password field. **No new menu item.**
- New public auth routes, next to the existing `/auth/login` and `/auth/register`, using the same layout (AuthHero left, form card right on desktop; card over the hero on mobile):
  - `/[locale]/auth/forgot-password`
  - `/[locale]/auth/reset-password`
  - shared callback: the existing `/[locale]/auth/callback` (client) + `/api/auth/callback` (server) get the new logic (ADR-002).

### Wireframes (text)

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

### States: empty / loading / error / expired link / success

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

### Can the operations agent do it?

No. Password reset is an unauthenticated, self-service flow. Out of scope.

### UX criteria

- **AC-UX-1 — Where it lives.** "Forgot password?" is a link on the login form under the password field. There are no new menu items. The new routes sit under the existing `/[locale]/auth/` group and reuse the login layout (AuthHero + card).
- **AC-UX-2 — Flow.** Login → Forgot password → neutral confirmation → email → callback → Set new password → login with success banner. Signup email → callback → signed in → onboarding.
- **AC-UX-3 — States.** Empty, loading, invalid input, error, rate limited, expired/used link, direct visit without a session, and success are all covered as in the table, in both languages.
- **AC-UX-4 — Layout.** 1280 and 375 as in the wireframes. No horizontal overflow at 375. Touch targets ≥ 44 px. Labels tied to inputs, errors announced (`aria-live`), visible focus ring.
- **AC-UX-5 — i18n.** Every new string is a next-intl key with en/es parity. No hard-coded English on the new screens.

## Goals / Non-Goals

**Goals:** self-service reset for portal users; email links (recovery and signup) land signed in on the right screen, in the right language, from any device.

**Non-goals:** KAN-279, SMTP/Resend/template changes, technician app changes, logged-in password change, database changes.

## Decisions

Gabriel approved on 10 Dec 2026 with the recommended answers: fragment handling on the client callback (no PKCE, no template change), sign out after saving, min 8 / max 100, neutral message even when throttled, KAN-279 separate, no language switcher on the auth pages.


### ADR-001: Routes and entry point

**Status:** Accepted (10 Dec 2026)

#### Context
The portal login has no reset entry. Jira says "enlace en `/[locale]/login`", but the real login route is `/[locale]/auth/login`.

#### Options
1. New routes under the existing auth group: `/[locale]/auth/forgot-password`, `/[locale]/auth/reset-password`.
2. New top-level routes `/[locale]/forgot-password`, `/[locale]/reset-password`.

#### Decision
Option 1. The middleware already treats `/auth/*` as public. The layout (AuthHero + card) is shared with login.

#### Consequences
- Link "Forgot password?" on the login form, under the password label. No new menu item.


### ADR-002: Shared auth callback for email links — fragment (implicit) vs PKCE vs `token_hash`

**Status:** Accepted (10 Dec 2026)

#### Context
Signup confirmation and recovery links are verified by Supabase and redirect to `redirect_to`, or to the Site URL `https://admin.cadenzaops.com`. The re-test shows the session arrives in the **URL fragment** (`#access_token=…&type=signup`), which is the implicit flow. The root redirects (307) to `/es/auth/login`, and no page reads the fragment.

#### Options
1. **Client-side fragment handling** on `/[locale]/auth/callback` (under `/auth/`, so the middleware does not redirect it): parse `#access_token`, `#refresh_token`, `type`, `error`; `supabase.auth.setSession`; route by `type`. Keep the server `/api/auth/callback` for `?code` and `?token_hash&type`.
2. **PKCE** (`/auth/callback?code=…`): `exchangeCodeForSession` needs the code verifier stored in the browser that started the flow. Email links are often opened in another browser or device, so it fails there.
3. **`token_hash` links in the templates:** change the button to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery|signup`. The server verifies with `verifyOtp`. Robust and cross-device, but needs a Dashboard template change (Gabriel) and re-testing of the branded templates.

#### Decision
**Option 1 as the baseline**, with the existing server path for `token_hash`/`code`. The callback supports all three formats, so a later switch to option 3 needs no app change. **Not PKCE** for email links.

Routing by `type`:
- `signup` (and `email`, `magiclink`) → `/{locale}/onboarding` (or dashboard if onboarding is complete).
- `recovery` → `/{locale}/auth/reset-password`.
- `error` / `otp_expired` → login with the translated expired-link message.

Landing target: the email `redirectTo` should point to the callback, not the root. **Safety net:** the login page (`/[locale]/auth/login`) also checks `window.location.hash` for `access_token` / `error` and forwards to the callback logic. That way a link that falls back to the Site URL (root → login, fragment kept) still works.

#### Consequences
- No email template change required. Allow-list must include the portal callback (Dashboard, Gabriel).
- Tokens live briefly in the URL; they are cleared with `history.replaceState` and never logged.


### ADR-003: Recovery session handling

**Status:** Accepted (10 Dec 2026)

#### Decision
The recovery session is a normal Supabase session in cookies. The set-new-password page checks `getUser()`; if there is no user, it shows the expired-link state. After `updateUser({ password })` succeeds → `signOut()` → login `?reset=success`.

#### Consequences
- No recovery session left open on shared computers. Clear success path.


### ADR-004: Password rules

**Status:** Accepted (10 Dec 2026)

#### Options
1. Min 8 / max 100 (register form, technician app).
2. Min 6 (`/api/user/password`).
3. Stronger policy (upper/lower/number/symbol).

#### Decision
Option 1: min 8, max 100, plus a confirm field. Supabase `weak_password` / `same_password` errors map to translated messages.


### ADR-005: Rate limits and error messages

**Status:** Accepted (10 Dec 2026)

#### Decision
- Request goes through `POST /api/auth/forgot-password` with the existing in-app `RATE_LIMITS.auth` (20 / 60 s per IP).
- The response to the user is always the **neutral** confirmation, including for unknown emails and Supabase email rate limits. Only invalid format and our IP 429 show an error.
- Resend button: 60 s cooldown, matching Supabase's per-user cooldown.


### ADR-006: i18n

**Status:** Accepted (10 Dec 2026)

#### Decision
next-intl flat keys in `messages/en.json` / `es.json` (table in `spec.md`). The locale is passed to the callback as `?locale=` in `redirectTo`; fallback `NEXT_LOCALE` cookie, then `es` (default).


### ADR-007: KAN-279 relation

**Status:** Accepted (10 Dec 2026)

#### Context
KAN-279 is the hard-coded English toast "Registration successful! Please check your email to verify your account." in `auth-form.tsx` ~L97. The "Forgot password?" link is added in the same file.

#### Decision
Out of scope; it stays in its own ticket.

## Supabase Dashboard settings (Gabriel, only with his OK)

| Setting | Needed value | Why |
|---------|--------------|-----|
| Redirect URLs allow-list | `https://admin.cadenzaops.com/auth/callback`, `https://admin.cadenzaops.com/*/auth/callback`, `http://localhost:*/auth/callback` (plus the existing `cadenza://` for the technician app) | So `redirectTo` is honored instead of falling back to the Site URL. |
| Email templates (Reset password, Confirm signup) | Option A (recommended): keep `{{ .ConfirmationURL }}` and fix only the allow-list + callback. Option B: change the button to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery` (and `type=signup`). | See ADR-002. |

## Risks / Trade-offs

- **Email opened on another device/browser.** With PKCE the `code` can only be exchanged in the browser that requested the reset (it holds the code verifier), so it fails. `token_hash` and implicit fragments work anywhere. This is a reason against PKCE (ADR-002).
- **Email security scanners** (Outlook Safe Links, etc.) may pre-open links and consume one-time tokens. Keep the link as a button click. If this shows up, consider a "Continue" interstitial on the callback before verifying.
- **User already signed in** as someone else and opens a recovery link: the recovery session replaces the current one. After saving, sign out and go to login.
- **OAuth-only accounts** (Google/Apple): Supabase still sends a reset email if the address exists. Setting a password adds password sign-in. Neutral message either way.
- **Locale:** if the email link has no locale, use the `NEXT_LOCALE` cookie, else default `es`.
- **Technician app deep link** (`cadenza://`): if the technician app is installed and the allow-list has `cadenza://`, its own links open the app. The portal does not change that.

### Technician mobile app
- **Nothing required for KAN-278.** The app already has a "Forgot password" request screen.
- **Gap to flag:** the app has no screen to **set** a new password from the email link, and no `PASSWORD_RECOVERY` handling. If its `redirectTo` (`cadenza://…`) is not allowed, Supabase falls back to the Site URL, and after this ticket the technician lands on the **portal** set-new-password page in the browser, which works. So technicians are covered through the portal.
- **Recommendation:** a follow-up ticket only if we want an in-app "set new password" screen (deep link → recovery session → `updateUser`). Not part of KAN-278.

## Rollback

Revert the PR. The login page goes back to having no link, and email links behave as today. If the Redirect URLs allow-list was changed, restore the previous values (screenshot before changing). No data to restore.

## Implementation notes (10 Dec 2026)

- `redirectTo` for the recovery email is `{origin}/{locale}/auth/callback?type=recovery&locale={locale}` (locale in the path as well as the query), so the middleware never has to add a locale prefix.
- Pure routing helpers live in `admin-portal/src/lib/auth-callback.ts`, shared by the client page and the server route.
- When there is no locale in the link or cookie, the server callback now defaults to `es` (was `/en`), matching the middleware default.
- Out-of-scope fix: the Spanish Google button label ("Inicio con Google (próximamente)") pushed login and register 3 px wider than a 375 px screen. The button now wraps.
- Known, pre-existing: `AuthHero` picks a random photo at module load, which causes a hydration warning in dev; and `e2e/auth.spec.ts` asserts raw message keys and fails on develop.
- Remaining: Gabriel adds the portal callback to the Supabase Redirect URLs allow-list (task 7.3).
