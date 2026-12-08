# KAN-278 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-278 |
| **Status** | Drafted — awaiting Gabriel's approval of `spec.md` |

Docs first. **No product code, no migration, no Vercel / Supabase Dashboard changes from this docs branch.**

## Architecture today

1. Login/register: `AuthForm` → `POST /api/auth/login` / `POST /api/auth/register` (`signUp` with `emailRedirectTo = {origin}/api/auth/callback?next=/{locale}`).
2. Server callback `GET /api/auth/callback`: `code` → `exchangeCodeForSession`; `token_hash`+`type` → `verifyOtp`; redirect `next` (default `/en`); errors → `/en/auth/login?error=…`. No `type` branching.
3. Client `/[locale]/auth/callback`: forwards the query string to the server callback. No fragment handling.
4. Middleware: signed-out + path without `/auth/` → `/{locale}/auth/login`.
5. Emails: `supabase/templates/{confirm-signup,reset-password}.html` use `{{ .ConfirmationURL }}`.

## Proposed work after approval

1. **Login link:** in `auth-form.tsx` (login mode), add "Forgot password?" on the password label row → `/{locale}/auth/forgot-password` (locale-aware `Link` from `@/i18n/navigation`).
2. **Forgot password page:** `src/app/[locale]/auth/forgot-password/page.tsx` + `ForgotPasswordForm` component. Calls `POST /api/auth/forgot-password`. Neutral confirmation + 60 s resend.
3. **API:** `src/app/api/auth/forgot-password/route.ts`: validate email, IP rate limit, `resetPasswordForEmail(email, { redirectTo: \`${origin}/auth/callback?type=recovery&locale=${locale}\` })`, always return 200 neutral (except 400 invalid format / 429 IP).
4. **Shared callback (client):** extend `/[locale]/auth/callback`:
   - Parse `location.hash` (`access_token`, `refresh_token`, `type`, `error`, `error_code`) and query (`code`, `token_hash`, `type`, `error`).
   - Fragment with tokens → `supabase.auth.setSession({ access_token, refresh_token })` → `history.replaceState` to drop the hash.
   - Query `code` / `token_hash` → forward to `/api/auth/callback` with `type` and `locale`.
   - Route: `recovery` → `/{locale}/auth/reset-password`; `signup`/`email` → `/{locale}/onboarding`; errors → login with message key.
5. **Server callback:** branch on `type` the same way; keep `next` for OAuth (sanitized).
6. **Safety net:** login page reads the hash on mount; if it has `access_token` or `error` with a `type`, it forwards to the callback.
7. **Set new password page:** `src/app/[locale]/auth/reset-password/page.tsx` + form (new, confirm, show/hide). Guard: `getUser()`; none → expired-link card. Submit → `supabase.auth.updateUser({ password })` → `signOut()` → `/{locale}/auth/login?reset=success`.
8. **Login banners:** `?reset=success` → success banner; `?error=link_expired` → expired confirmation message.
9. **i18n:** keys from the copy table.
10. **Tests:** Jest (routes, callback parsing, validation, i18n parity, component states). Playwright `e2e/auth-reset-password.spec.ts` locally against Development with QA users; links from `supabaseAdmin.auth.admin.generateLink({ type: 'recovery' | 'signup', email })`, rewritten to the portal callback (fragment or `token_hash`) so no inbox is needed. Screenshots at 1280/375, MP4 in the PR.
11. **web-design-guidelines** before the UI PR.
12. **Dashboard (Gabriel, with OK):** add the portal callback to the Redirect URLs allow-list. No template change (ADR-002).

## Order

Login link → API + forgot page → shared callback (+ login safety net) → set-new-password → banners → i18n → tests → allow-list check on Development → PR.
