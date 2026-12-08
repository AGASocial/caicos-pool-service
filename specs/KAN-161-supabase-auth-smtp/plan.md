# KAN-161 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-161 |
| **Status** | Drafted — awaiting Gabriel's approval of `spec.md` |

Configuration and verification only. **No product code, no `supabase/` files, no migration, and no Vercel / Supabase / Resend setting changes from this docs branch.** Production and Development share one Supabase project (`ejhrfnauifgvopshnnuv`), so there is one Auth SMTP setting for both.

## Architecture (already on `develop`)

1. **Auth emails are sent by Supabase Auth**, not by the app:
   - Portal `POST /api/auth/register` → `supabase.auth.signUp({ emailRedirectTo: <origin>/api/auth/callback?next=/<locale> })`. The success toast says to check the email.
   - Technician app `register.tsx` → `supabase.auth.signUp(...)`.
   - Technician app `forgot-password.tsx` → `supabase.auth.resetPasswordForEmail(email, { redirectTo: Linking.createURL('/(auth)/login') })`.
   - The portal's `/api/auth/callback` handles `code` (PKCE) and `token_hash` + `type` (OTP verify).
2. **No magic link, Supabase invite, or email-change calls** in app code. Team invites are codes/links copied by the office (`cadenza_invite_codes`).
3. **App email goes through the Resend API** (`RESEND_API_KEY`): billing, customer reports, Monday digest. Separate path and separate key from Auth SMTP.
4. **Branded Auth template:** `docs/branding/email-confirm-signup.html` (Confirm signup, en). No Reset password template in the repo.
5. **Current SMTP state: unknown.** No connector exposes Supabase Auth SMTP settings. The read-only Resend check shows `hello.cadenzaops.com` **verified** in the cadenza account and **failed** in the older account.

## Proposed work after approval (no code)

1. **Verify (Gabriel).** Supabase → Authentication → Emails → SMTP Settings: record, with the password hidden, whether custom SMTP is on, plus host, port, username, sender email, and sender name. Also note Authentication → Sign In / Providers → **Confirm email** on/off, and Authentication → Rate Limits → emails per hour.
2. **Decide.**
   - Custom SMTP on, host `smtp.resend.com`, sender on `hello.cadenzaops.com`, and the password is a cadenza-account key → **no change**. Go to step 4.
   - Custom SMTP off (built-in service), or the key is from the older account, or the sender is on another domain → change needed. Gabriel approves it explicitly.
3. **Change (Gabriel only).** In the cadenza Resend account, create a dedicated API key (suggested `supabase-auth-smtp`, Sending access, domain-restricted if possible). In Supabase SMTP Settings: Enable custom SMTP, sender email `<chosen>@hello.cadenzaops.com`, sender name `Cadenza`, host `smtp.resend.com`, port `465`, username `resend`, password = the new key. Save. Optionally paste the branded templates.
4. **Test send (controlled mailbox only).**
   - Pick a QA address Gabriel controls (for example a `qa-billing-…@cadenzaops.com` alias). Never use a real user.
   - If **Confirm email** is on: sign up a new QA company/user through the portal register page, or use the technician app register.
   - Otherwise: use the technician app **Forgot password** for an existing **QA** user.
   - Check: the email arrives (also look in spam). The From header is `Cadenza <…@hello.cadenzaops.com>`. DKIM passes for `hello.cadenzaops.com`. The cadenza Resend account → Emails lists it as delivered. The link opens the app.
   - Clean up the QA user afterwards if one was created.
5. **Document.** Add a short runbook (for example `docs/setup/supabase-auth-smtp.md`) with setting **names** and the target values that are not secret, the test procedure, and rollback. Fill As built and add the `specs/README.md` row.

## Schema changes (describe only — do not apply)

None.

## Risks

| Risk | Mitigation |
|------|------------|
| Auth SMTP uses the older Resend account where the domain failed → Auth emails fail | Verify first (step 1). Switch to a cadenza-account key (step 3) |
| Auth uses the built-in service → only Supabase team members get emails, 2/hour | Enable custom SMTP |
| Secret leaks into chat, Jira, repo, screenshots | Gabriel enters keys himself. Screenshots hide the password. Grep before pushing docs |
| Test resets a real user's password | QA mailbox only. Never a real user (ticket rule) |
| Free-plan Resend daily cap (100/day) shared with app mail | Check the plan in Resend → Usage. Pro ($20/month) has no daily cap |
| Turning custom SMTP off as "rollback" falls back to the built-in limits | Record previous values privately before changing. Prefer restoring them |
| Shared project: a change affects Development and Production | One controlled test. QA addresses only |
| Changing the app's `RESEND_API_KEY` by mistake | Out of scope. Do not touch Vercel |

## Test plan

- Manual, dashboard-based: AC-1…AC-5 and AC-8 (see the traceability table in `spec.md`).
- Docs check: `git diff --stat origin/develop` lists only docs (AC-7). Secret scan of the diff (AC-6).
- No unit tests, no Playwright, no E2E video (no app code).

## Rollout

- **Now (this docs branch):** spec, plan, decisions, tasks only. No PR, same as the KAN-32 and KAN-64 spec drafts.
- **Gate:** Gabriel approves `spec.md` and answers questions 1–8. ADRs move from Proposed to Accepted.
- **After approval:** Gabriel verifies the SMTP screen. If needed, and with his explicit OK, he switches to Resend SMTP (cadenza account). Controlled test send. Runbook committed on a docs branch. Jira KAN-161 → Done when the DoD is met: verified, fixed if needed, test delivered, no secrets.
