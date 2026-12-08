# KAN-278 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-278

> Status: **Drafted — awaiting Gabriel's approval.** No code, no migration, no Vercel / Supabase changes.

## Docs (this branch)

- [x] Inventory: login, register, server/client callbacks, middleware root redirect, email templates, technician app, password rules, rate limits, i18n
- [x] Add shared callback for signup confirmation (fragment on Site URL root) to the scope
- [x] Spec (`spec.md`: inventory, Análisis UX previo with AC-UX-1..5 and wireframes, scope, requirements, AC-1..14, no migration, costs, rollback, technician app, questions)
- [x] Plan (`plan.md`), decisions (`decisions.md`, ADR-001..007 Proposed), tasks (`tasks.md`)
- [ ] **Gabriel approves `spec.md`**

## Implementation (only after approval)

- [ ] "Forgot password?" link on login (`auth-form.tsx`)
- [ ] `POST /api/auth/forgot-password` (neutral response, IP rate limit, `redirectTo` with `type=recovery&locale`)
- [ ] Forgot password page + neutral confirmation + 60 s resend
- [ ] Shared callback: fragment (implicit) + `token_hash` / `code`; `type=signup` → onboarding, `type=recovery` → reset-password; expired errors
- [ ] Login page safety net for fragments
- [ ] Set new password page (guard, rules, update, sign out, login banner)
- [ ] i18n en/es keys
- [ ] Jest + Playwright (Development, QA users, `generateLink`); screenshots 1280/375; MP4
- [ ] web-design-guidelines before the UI PR
- [ ] Gabriel: Redirect URLs allow-list includes the portal callback
- [ ] PR → `develop`; production with Gabriel's OK; fill As built
