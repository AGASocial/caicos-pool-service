# Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-278

## 1. Planning

- [x] 1.1 Inventory of login, register, callbacks, middleware, email templates, technician app, password rules, rate limits, i18n
- [x] 1.2 Proposal, design (UX analysis + ADR-001..007), delta specs `password-recovery` and `auth-email-callback`
- [x] 1.3 Gabriel approves the proposal (10 Dec 2026, recommended answers)

## 2. Request a reset link

- [ ] 2.1 "Forgot password?" link on the login password row (`auth-form.tsx`)
- [ ] 2.2 `POST /api/auth/forgot-password`: email check, IP rate limit, `resetPasswordForEmail` with `redirectTo = {origin}/{locale}/auth/callback?type=recovery&locale={locale}`, neutral 200
- [ ] 2.3 Forgot-password page and form: neutral "Check your email" card, 60 s resend countdown, back to sign in

## 3. Shared callback

- [ ] 3.1 Pure helpers in `src/lib/auth-callback.ts`: parse fragment and query, sanitize locale and `next`, pick the destination by type
- [ ] 3.2 Client `/[locale]/auth/callback`: fragment → `setSession` → clear the hash → route; query → server callback; errors → expired state
- [ ] 3.3 Server `/api/auth/callback`: route by `type` and `locale` after `verifyOtp` / `exchangeCodeForSession`; expired errors per type
- [ ] 3.4 Login page forwards a fragment with `access_token` or `error` to the callback

## 4. Set new password

- [ ] 4.1 Set-new-password page and form: guard on session, new + confirm with show/hide, `updateUser`, `signOut`, login `?reset=success`
- [ ] 4.2 Expired-link card with "Send a new link"
- [ ] 4.3 Login banners for `?reset=success` and `?error=link_expired`

## 5. Copy

- [ ] 5.1 en/es keys from the design copy table in `messages/en.json` and `messages/es.json`

## 6. Tests (scenario → test)

- [ ] 6.1 Jest `api/auth/forgot-password`: valid email → `resetPasswordForEmail` with recovery redirect; unknown email and Supabase rate limit → same neutral 200; invalid email → 400; IP limit → 429 (password-recovery: Request a reset link, Neutral confirmation)
- [ ] 6.2 Jest `lib/auth-callback`: fragment and query parsing, destination by type, expired errors, `//evil.example` and unknown locale rejected (auth-email-callback: all requirements)
- [ ] 6.3 Jest `api/auth/callback`: `token_hash` + `type=recovery` → reset-password; `type=signup` → onboarding; failure → expired state per type
- [ ] 6.4 Jest i18n parity for the new keys (password-recovery: Bilingual copy)
- [ ] 6.5 Playwright `e2e/auth-reset-password.spec.ts` against Development with QA users and `auth.admin.generateLink`: login link, forgot-password confirmation, recovery link → set password → login with new password, expired link, signup link → onboarding
- [ ] 6.6 Existing `e2e/auth.spec.ts` still passes
- [ ] 6.7 Screenshots at 1280 and 375 px with no horizontal overflow: login with link, forgot-password, confirmation, set-new-password, expired-link

## 7. Ship

- [ ] 7.1 web-design-guidelines review of the new screens
- [ ] 7.2 PR to `develop` with screenshots
- [ ] 7.3 Gabriel: add `https://admin.cadenzaops.com/*/auth/callback` (and `http://localhost:*/*/auth/callback` for Development) to Supabase Auth Redirect URLs
- [ ] 7.4 After merge: record the PR and any deltas in design.md, `openspec archive kan-278-reset-password`, move Jira KAN-278 to Done
