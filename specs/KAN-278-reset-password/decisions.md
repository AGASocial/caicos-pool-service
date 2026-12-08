# KAN-278 — Decision log

ADR-style entries. All ADRs are **Proposed** until Gabriel approves `spec.md`.

---

## ADR-001: Routes and entry point

**Status:** Proposed

### Context
The portal login has no reset entry. Jira says "enlace en `/[locale]/login`", but the real login route is `/[locale]/auth/login`.

### Options
1. New routes under the existing auth group: `/[locale]/auth/forgot-password`, `/[locale]/auth/reset-password`.
2. New top-level routes `/[locale]/forgot-password`, `/[locale]/reset-password`.

### Decision
Option 1. The middleware already treats `/auth/*` as public. The layout (AuthHero + card) is shared with login.

### Consequences
- Link "Forgot password?" on the login form, under the password label. No new menu item.

---

## ADR-002: Shared auth callback for email links — fragment (implicit) vs PKCE vs `token_hash`

**Status:** Proposed

### Context
Signup confirmation and recovery links are verified by Supabase and redirect to `redirect_to`, or to the Site URL `https://admin.cadenzaops.com`. The re-test shows the session arrives in the **URL fragment** (`#access_token=…&type=signup`), which is the implicit flow. The root redirects (307) to `/es/auth/login`, and no page reads the fragment.

### Options
1. **Client-side fragment handling** on `/[locale]/auth/callback` (under `/auth/`, so the middleware does not redirect it): parse `#access_token`, `#refresh_token`, `type`, `error`; `supabase.auth.setSession`; route by `type`. Keep the server `/api/auth/callback` for `?code` and `?token_hash&type`.
2. **PKCE** (`/auth/callback?code=…`): `exchangeCodeForSession` needs the code verifier stored in the browser that started the flow. Email links are often opened in another browser or device, so it fails there.
3. **`token_hash` links in the templates:** change the button to `{{ .SiteURL }}/auth/callback?token_hash={{ .TokenHash }}&type=recovery|signup`. The server verifies with `verifyOtp`. Robust and cross-device, but needs a Dashboard template change (Gabriel) and re-testing of the branded templates.

### Decision
**Option 1 as the baseline**, with the existing server path for `token_hash`/`code`. The callback supports all three formats, so a later switch to option 3 needs no app change. **Not PKCE** for email links.

Routing by `type`:
- `signup` (and `email`, `magiclink`) → `/{locale}/onboarding` (or dashboard if onboarding is complete).
- `recovery` → `/{locale}/auth/reset-password`.
- `error` / `otp_expired` → login with the translated expired-link message.

Landing target: the email `redirectTo` should point to the callback, not the root. **Safety net:** the login page (`/[locale]/auth/login`) also checks `window.location.hash` for `access_token` / `error` and forwards to the callback logic. That way a link that falls back to the Site URL (root → login, fragment kept) still works.

### Consequences
- No email template change required. Allow-list must include the portal callback (Dashboard, Gabriel).
- Tokens live briefly in the URL; they are cleared with `history.replaceState` and never logged.

---

## ADR-003: Recovery session handling

**Status:** Proposed

### Decision
The recovery session is a normal Supabase session in cookies. The set-new-password page checks `getUser()`; if there is no user, it shows the expired-link state. After `updateUser({ password })` succeeds → `signOut()` → login `?reset=success`.

### Consequences
- No recovery session left open on shared computers. Clear success path.

---

## ADR-004: Password rules

**Status:** Proposed

### Options
1. Min 8 / max 100 (register form, technician app).
2. Min 6 (`/api/user/password`).
3. Stronger policy (upper/lower/number/symbol).

### Decision
Option 1: min 8, max 100, plus a confirm field. Supabase `weak_password` / `same_password` errors map to translated messages.

---

## ADR-005: Rate limits and error messages

**Status:** Proposed

### Decision
- Request goes through `POST /api/auth/forgot-password` with the existing in-app `RATE_LIMITS.auth` (20 / 60 s per IP).
- The response to the user is always the **neutral** confirmation, including for unknown emails and Supabase email rate limits. Only invalid format and our IP 429 show an error.
- Resend button: 60 s cooldown, matching Supabase's per-user cooldown.

---

## ADR-006: i18n

**Status:** Proposed

### Decision
next-intl flat keys in `messages/en.json` / `es.json` (table in `spec.md`). The locale is passed to the callback as `?locale=` in `redirectTo`; fallback `NEXT_LOCALE` cookie, then `es` (default).

---

## ADR-007: KAN-279 relation

**Status:** Proposed

### Context
KAN-279 is the hard-coded English toast "Registration successful! Please check your email to verify your account." in `auth-form.tsx` ~L97. The "Forgot password?" link is added in the same file.

### Decision
Out of scope. It is a one-line i18n change, so it can be bundled if Gabriel prefers one PR (question 6).
