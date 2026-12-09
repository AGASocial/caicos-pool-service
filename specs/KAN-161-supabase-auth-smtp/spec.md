# KAN-161 — Custom SMTP for Supabase Auth emails

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-161 |
| **Epic** | [KAN-28](https://agasocial.atlassian.net/browse/KAN-28) |
| **Related** | App-sent email through Resend (billing [KAN-148](https://agasocial.atlassian.net/browse/KAN-148), customer reports [KAN-151](https://agasocial.atlassian.net/browse/KAN-151), Monday digest [KAN-154](https://agasocial.atlassian.net/browse/KAN-154)). Branded Auth template `docs/branding/email-confirm-signup.html`. The standing rule on the Resend API key (see "Credentials and the Resend key rule"). |
| **Status** | Built — templates on `develop` Dec 8, 2026; production Dec 9, 2026 (SMTP paste still Gabriel / dashboard) |
| **PR** | [#117](https://github.com/AGASocial/caicos-pool-service/pull/117) → `develop`; [#119](https://github.com/AGASocial/caicos-pool-service/pull/119) → `main` |

> Privacy: no customer or staff data in this file. Details in Jira. This repo is public.
>
> No secrets here: no API keys, no SMTP passwords, no key IDs. Only setting names, host names, and non-secret sender addresses.

KAN-161 is an **operations / configuration ticket**, not a feature. The goal is to confirm that Supabase Auth emails (signup confirmation, password reset, magic link, invite, email change) go out through a custom SMTP provider that belongs to the **current Cadenza Resend account**, from a sender on the verified domain `hello.cadenzaops.com`. If they don't, Gabriel fixes the SMTP settings himself, with his OK first. Then one test send to a controlled mailbox proves it.

This docs branch adds no application code, no `supabase/` files, and no migration. It changes no Vercel, Supabase, or Resend setting.

## What already exists (checked 7 Dec 2026, read-only)

### Who sends which email

| Email | Who sends it | Notes |
|-------|--------------|-------|
| Signup confirmation (portal `/[locale]/auth/register` → `POST /api/auth/register` → `supabase.auth.signUp`) | **Supabase Auth** | The portal sends the user to login with the toast "Registration successful! Please check your email to verify your account." (hard-coded English, see Edge cases). |
| Signup confirmation (technician app `register.tsx` → `supabase.auth.signUp`) | **Supabase Auth** | The technician app then goes straight to the tabs screen. If "Confirm email" is on and the confirmation email fails, the technician cannot log in later. |
| Password reset (technician app `forgot-password.tsx` → `resetPasswordForEmail`, `redirectTo = Linking.createURL('/(auth)/login')`, scheme `cadenza`) | **Supabase Auth** | The screen says "If an account exists for {email}, you will receive a reset link shortly. Check your inbox and spam folder." The **admin portal has no "Forgot password" link**, so today only the technician app triggers reset emails. |
| Magic link / OTP, Supabase invite, email change | **Supabase Auth** | No app code calls `signInWithOtp`, `inviteUserByEmail`, or email change. These templates are only sent if someone uses them from the Supabase dashboard or a future feature. |
| Team invites | App, **no email** | Team → Invite creates an invite code / link (`cadenza_invite_codes`) that the office copies and shares by hand. No Auth invite email. |
| Billing, customer reports, Monday digest | **App → Resend API** (`RESEND_API_KEY` in Vercel `cadenza.app`) | Senders: `BILLING_EMAIL_FROM` default `Cadenza <billing@hello.cadenzaops.com>`, `REPORTS_EMAIL_FROM` default `Cadenza <reports@hello.cadenzaops.com>`, `DIGEST_EMAIL_FROM` default `Cadenza <notifications@hello.cadenzaops.com>`. Out of scope for KAN-161, but they share the Resend quota. |

### Supabase Auth SMTP setting: not visible to the connectors

- The Supabase connector has no tool that reads Auth configuration (SMTP host, sender, or whether custom SMTP is on). The auth logs for the last 24 hours have no SMTP or "mail sent" entries. The edge logs show **no** `/auth/v1/signup`, `/recover`, `/otp`, `/invite`, or `/resend` requests in the last 24 hours, only admin user create/list/delete from E2E cleanup. **So it is still unverified whether Auth uses custom SMTP, and with which host and sender.** This matches the November 2026 finding in the ticket.
- Aggregate Auth data (counts only, no identities): 2 users have ever had a confirmation email sent, and 1 user a recovery email. Recent signups are mostly E2E QA users created by the admin API with `email_confirm: true`, which sends no email. There is no evidence either way about deliverability from these counts.
- Only Gabriel can see the SMTP screen: Supabase Dashboard → Authentication → **Emails** → **SMTP Settings**. Needed from him: a screenshot or a typed list with the **password field hidden**, showing *Enable custom SMTP* on/off, *Sender email*, *Sender name*, *Host*, *Port*, and *Username*.

### Resend accounts and domains (read-only through the two Resend connectors)

| Resend connector | `hello.cadenzaops.com` | Other domains | API keys (names only) |
|------------------|------------------------|---------------|-----------------------|
| **`cadenza`** (current Cadenza account) | **verified**, sending enabled, region us-east-1 (created 6 Nov 2026) | `mail.trycadenzaops.com` verified | 1 key, named "Onboarding" |
| default connector (older account) | **failed** (created 23 Oct 2026) | other products' domains | — |

- `hello.cadenzaops.com` is **verified in the Resend account named cadenza**. That meets the condition in the standing rule ("until hello.cadenzaops.com is verified in the Resend account named cadenza"). The rule also says the new key is created there and set through masked fields by Gabriel. See "Credentials and the Resend key rule".
- Vercel project `cadenza.app` has `RESEND_API_KEY` in Production, Preview and Development (name only). It was last updated about 284 days ago, which is before the cadenza Resend account existed. So the app's key is probably from the older account. KAN-161 does not change it. It matters because billing, reports and digest share this key. Treat it as a separate follow-up.
- Recent emails listed in the cadenza Resend account (5, all from 12 Nov) are unrelated outbound tests. Neither Resend list shows a Supabase Auth email (confirmation or reset). Either Auth has sent none recently, sends through the built-in service, or sends through the older account.

### Branded template in the repo

`docs/branding/email-confirm-signup.html` is a Cadenza-branded **Confirm signup** template, English only (`lang="en"`). It uses `{{ .ConfirmationURL }}`, `{{ .Email }}`, and `{{ .SiteURL }}`, and has a footer "Questions? Contact us at info@cadenzaops.com". Its header says to paste it into Supabase Dashboard → Authentication → Email Templates → Confirm signup. There is no branded **Reset password** template in the repo. Whether the branded confirm template is currently pasted into Supabase is unknown (the connectors don't expose templates).

## Análisis UX previo

### Usuario y momento

- A new **owner** signs up a company in the portal, or a **technician** signs up with an invite code in the technician app. Both expect a "confirm your email" message within a minute. If it never arrives, or lands in spam, they are stuck before they ever see the product.
- A **technician** who forgets their password uses "Forgot password" in the technician app and expects a reset link.
- The person who fixes delivery is **Gabriel** (dashboard access to Supabase and Resend). No office user configures SMTP.

### Job story

When I create my Cadenza account or reset my password, I want the email to arrive quickly, from a sender I recognize as Cadenza, in my language, so that I can finish signing up or get back in without asking support.

### Flujo

1. The user signs up (portal or technician app) or asks for a password reset (technician app).
2. Supabase Auth builds the email from its template and hands it to the configured SMTP server: the built-in Supabase service, or custom SMTP.
3. With custom SMTP through Resend, Resend accepts the message only if the sender's domain is verified in **that** Resend account and the SMTP password is a valid API key of **that** account. Otherwise the send fails, and the user's `signUp` / `resetPasswordForEmail` call returns an error (for example "Error sending confirmation email").
4. The email lands in the inbox with sender `Cadenza <…@hello.cadenzaops.com>`.
5. The user clicks the link. Supabase verifies the token and redirects to the app (`/api/auth/callback` in the portal, the `cadenza://` deep link in the technician app).

### Dónde vive en la navegación

**Nowhere in the app.** There is no new sidebar item, route, or settings screen. The configuration lives in two dashboards outside the app: Supabase → Authentication → Emails (SMTP Settings, Templates) and Resend → Domains / API keys / Emails. The only in-app surfaces are the existing auth screens (portal register/login, technician register / forgot password) and the email itself.

### Wireframe (texto) — branded Auth email

Based on `docs/branding/email-confirm-signup.html` (linen background, ink text, teal CTA, brass accents):

```
┌──────────────────────────────────────────────┐
│  [Cadenza logo]                              │   ← from: Cadenza <accounts@… or billing@hello.cadenzaops.com>
│                                              │
│  Confirm your email address                  │   ← Reset: "Reset your password"
│  You're one step away from your Cadenza      │
│  account. Confirm {email} to finish signing  │
│  up and start coordinating your team.        │
│                                              │
│  [ Confirm email address → ]                 │   ← teal button, links to {{ .ConfirmationURL }}
│                                              │
│  This link expires soon for your security.   │
│  If you didn't create an account, you can    │
│  safely ignore this email.                   │
│  Button not working? Copy and paste: {url}   │
│                                              │
│  Questions? Contact us at info@cadenzaops.com│
│  © Cadenza · cadenzaops.com                  │
└──────────────────────────────────────────────┘
```

Mobile mail clients (≈375 px): single column, button full width, no horizontal scroll.

### Estados: vacío / carga / error / prohibido / solo lectura

| State | What the user sees today | Target |
|-------|--------------------------|--------|
| **Loading** | Submit button spinner on register / forgot password while Auth answers. | Unchanged. |
| **Success (signup)** | Portal toast "Registration successful! Please check your email to verify your account." (English only), then login page. | Unchanged in this ticket (copy is a small follow-up, see Edge cases). |
| **Success (reset)** | Technician app: "If an account exists for {email}, you will receive a reset link shortly. Check your inbox and spam folder." | Unchanged. |
| **Email never arrives (SMTP misconfigured)** | The user waits. Depending on the failure, `signUp` may show an "Error sending confirmation email" message, or succeed while no email is sent. | After KAN-161: the test send proves delivery from the right sender. |
| **Rate limited** | Auth `429` `over_email_send_rate_limit` ("email rate limit exceeded"). With the built-in service this happens after 2 emails per hour for the whole project. | With custom SMTP the default is 30 per hour. |
| **Recipient not authorized (built-in service only)** | Auth refuses to send to addresses that are not Supabase organization team members ("Email address not authorized"). | Does not happen with custom SMTP. |
| **Empty / forbidden / read-only** | Not applicable: there is no screen for this ticket. | — |

### Copy (en / es)

No app copy changes in scope. Email templates (dashboard):

| Template | en | es |
|----------|----|----|
| Confirm signup (exists in repo, en only) | Confirm your email address | Confirma tu correo electrónico (to write if bilingual is approved) |
| Reset password (not in repo) | Reset your password | Restablece tu contraseña (to write if approved) |

### ¿Lo puede hacer el agente de operaciones?

No. The ops agent has no access to Supabase Auth settings or Resend keys, and must not get any. It may later point a user who says "I didn't get the confirmation email" to check spam. This ticket adds nothing for the agent.

### Criterios UX

- **AC-UX-1:** No new sidebar item, route, or settings screen in the portal or technician app. Navigation is unchanged.
- **AC-UX-2:** Every Auth email that the product can trigger (signup confirmation, password reset; plus magic link / invite / email change if ever used) arrives from a sender on `hello.cadenzaops.com` with display name **Cadenza**.
- **AC-UX-3:** The Auth emails use the Cadenza-branded template style (the existing `email-confirm-signup.html` look), with a working button and a copy-paste link fallback.
- **AC-UX-4:** On failure, the user sees the existing error message from the auth screen (no blank screen, no infinite spinner). The rate-limit error is documented for support.
- **AC-UX-5:** Email language: either English only (as the existing branded template), or bilingual en + es in one email, per Gabriel's answer to question 6.

## Problem

Supabase Auth sends its own emails (signup confirmation, password reset, and potentially magic link, invite, and email change). It uses either Supabase's built-in email service, which is **not for production**: it only delivers to Supabase organization team members, allows **2 emails per hour** per project, and has no delivery SLA. Or it uses a custom SMTP server. The Cadenza email domain moved to a new Resend account named **cadenza** in November 2026. If Auth's custom SMTP still uses a key from the older Resend account, where `hello.cadenzaops.com` shows **failed**, Auth emails can fail or be rejected. If Auth still uses the built-in service, real users outside the Supabase team may not get confirmation or reset emails at all. The connectors cannot read the SMTP setting, so nobody has verified which case is true.

## Scope

### In scope

- Verify, read-only where possible, whether Supabase Auth (`ejhrfnauifgvopshnnuv`) uses custom SMTP, and with which host, port, sender email, and sender name. Gabriel provides a screenshot with the password hidden, or reads it out.
- If it uses the built-in service or the older Resend account's key: switch it to Resend SMTP with a key from the **cadenza** Resend account, sender on `hello.cadenzaops.com`. **Gabriel makes the change himself, after approving it.**
- One test send of an Auth email (signup confirmation or password reset) to a **controlled mailbox** (QA or Gabriel's own test inbox, never a real user's reset), and check in Resend → Emails that it was sent from the cadenza account with the right sender.
- Document the target settings, the rate limit, the templates, costs, the rollback, and a short runbook in `docs/`.

### Non-goals

- Changing the app's `RESEND_API_KEY` in Vercel (billing, reports, digest). Separate follow-up under the same standing rule.
- Any application code, migration, Supabase Edge Function, or Send Email hook.
- Adding a "Forgot password" screen to the admin portal.
- Changing "Confirm email" on/off, redirect URL allow-lists, or Auth providers.
- Deleting or rotating keys in the older Resend account.
- Customer or marketing email.

## Requirements

1. **Provider.** Supabase Auth custom SMTP points to **Resend**: host `smtp.resend.com`, port `465` (implicit TLS), username `resend`, password = a Resend API key **from the cadenza account**.
2. **Sender.** Sender email on `hello.cadenzaops.com`, sender name `Cadenza` (question 3 picks the local part).
3. **Key isolation.** The Supabase SMTP password is a **dedicated** Resend API key (for example named `supabase-auth-smtp`, Sending access, restricted to `hello.cadenzaops.com` if Resend offers domain restriction), not the app's Vercel `RESEND_API_KEY`. Rotating one must not break the other.
4. **Gabriel-only secrets.** Gabriel creates the key in the cadenza Resend account and types it into the Supabase SMTP password field himself. Nobody pastes it in chat, Jira, the repo, or logs. Screenshots hide the password.
5. **Approval gate.** No production SMTP change before Gabriel's explicit OK.
6. **Verification.** After the change, one Auth email to a controlled mailbox is delivered and appears in the cadenza Resend account's email list with the expected sender. Supabase Auth logs show no SMTP error.
7. **Rate limit.** The Auth email rate limit (Authentication → Rate Limits) is reviewed. Supabase sets 30 per hour when custom SMTP is enabled. Keep 30 unless signup volume needs more.
8. **Templates.** Keep or paste the branded Confirm signup template. Decide on a branded Reset password template and on Spanish (question 6).
9. **No code, no migration, no app env var.** Docs/runbook only.
10. **Shared project.** Production and Development share `ejhrfnauifgvopshnnuv`, so one SMTP setting serves both. Test sends use QA addresses only.

## Acceptance criteria

- **AC-1 (verified).** It is recorded (in the Jira ticket or the runbook, without secrets) whether Auth uses custom SMTP, and the host, port, sender email, and sender name. The source is Gabriel's masked screenshot or his written confirmation.
- **AC-2 (right account).** Custom SMTP is enabled with host `smtp.resend.com`, username `resend`, and a password that is an API key of the **cadenza** Resend account (shown by the key's name in that account, never its value).
- **AC-3 (right sender).** Sender email is on `hello.cadenzaops.com` and sender name is `Cadenza`.
- **AC-4 (delivery test).** A signup confirmation or password reset requested for a controlled QA mailbox is **delivered**. It shows the expected sender, and it appears in the **cadenza** Resend account's Emails list as delivered. No real user's password is reset.
- **AC-5 (no built-in limits).** Auth does not return "Email address not authorized" for a non-team QA address, and the Auth email rate limit is at least 30 per hour.
- **AC-6 (secrets).** No secret appears in the repo, Jira, chat, screenshots, or logs. A grep of the docs branch finds no key-looking strings.
- **AC-7 (no code).** No application code, migration, or Vercel env var changes. Only docs are added.
- **AC-8 (rollback documented).** The runbook says how to go back: re-enter the previous SMTP values (Gabriel keeps them privately, outside the repo) or turn custom SMTP off, and what the consequences are.
- **AC-UX-1…5.** As in Análisis UX previo.

## Data model & API

No database or API changes. Configuration only:

| Where | Setting | Target |
|-------|---------|--------|
| Supabase → Authentication → Emails → SMTP Settings | Enable custom SMTP | On |
| | Sender email | `<local part>@hello.cadenzaops.com` (question 3) |
| | Sender name | `Cadenza` |
| | Host / Port | `smtp.resend.com` / `465` |
| | Username | `resend` |
| | Password | dedicated API key from the cadenza Resend account (Gabriel enters it) |
| | Minimum interval per user | keep default (60 s) |
| Supabase → Authentication → Rate Limits | Emails sent per hour | 30 (Supabase default with custom SMTP), adjustable |
| Supabase → Authentication → Emails → Templates | Confirm signup / Reset password | branded template(s) (question 6) |
| Resend (cadenza account) → API keys | dedicated key `supabase-auth-smtp` | Sending access, domain `hello.cadenzaops.com` if restriction is available |

## Costs (public list prices, checked 7 Dec 2026)

Sources: [Resend pricing](https://resend.com/pricing), [Resend account quotas and limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits), [Resend + Supabase SMTP](https://resend.com/docs/send-with-supabase-smtp), [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits). Excludes tax.

| Item | Price / limit |
|------|---------------|
| Resend **Free** (transactional) | **$0 / month**: 3,000 emails / month, **100 emails / day** (UTC day), up to 3 domains. Sent **and received** emails count. |
| Resend **Pro** | **$20 / month**: 50,000 emails / month, no daily limit, overage $0.90 per 1,000 (only if pay-as-you-go is enabled). **$35 / month**: 100,000 / month. |
| Resend Scale | from $90 / month (100,000) |
| Supabase built-in Auth email | $0, but **2 emails / hour** per project and team members only. Not for production. |
| Supabase custom SMTP | No Supabase surcharge. Default **30 emails / hour**, adjustable in Rate Limits. |
| Auth email volume (Cadenza) | Very small: signups + password resets. Historically only a handful of Auth emails have ever been sent (aggregate markers). |

**Expected cost of KAN-161: $0 extra.** Auth emails are a few per day at most, and they share the cadenza Resend account's existing quota with billing, reports, and digest emails. The only risk is the Free plan's **100 emails/day** cap. If the account is on Free and all Cadenza mail together passes 100 in a UTC day, Resend returns `429 daily_quota_exceeded` and does **not** retry. That would also block Auth emails. Moving to Pro ($20/month) removes the daily cap. Which plan the cadenza Resend account is on is **not visible** through the connector. Gabriel can check Resend → Settings → Usage.

## Credentials and the Resend key rule

Standing rule (Gabriel, via Cadenza): *do not change Cadenza's Resend API key until it is confirmed that `hello.cadenzaops.com` is verified in the Resend account named cadenza. Then the API key is created in that account and set through masked fields by Gabriel, never pasted in chat and never taken from the Resend connector.*

Status on 7 Dec 2026: the cadenza Resend connector lists `hello.cadenzaops.com` as **verified** (sending enabled). The older account's connector lists it as **failed**. That satisfies the domain condition, but creating and entering keys stays with Gabriel.

Procedure after approval (Gabriel does every secret step):

1. Gabriel opens Supabase → Authentication → Emails → SMTP Settings and records (masked) whether custom SMTP is on, plus host, port, username, sender email, and sender name. → AC-1.
2. If a change is needed and Gabriel approves: in the **cadenza** Resend account, Gabriel creates a dedicated API key (suggested name `supabase-auth-smtp`, Sending access, limited to `hello.cadenzaops.com`).
3. Gabriel enters it as the SMTP **Password** in Supabase, with host `smtp.resend.com`, port `465`, username `resend`, and the chosen sender. Saves.
4. Test send to a controlled QA mailbox (see plan). → AC-4.
5. The app's Vercel `RESEND_API_KEY` is **not** touched by KAN-161.

## Rollback

1. If the new SMTP settings fail the test: Gabriel re-enters the previous SMTP values (he keeps them privately, not in the repo), or turns custom SMTP off to return to the built-in service. Note that the built-in service only delivers to Supabase team members, at 2 per hour.
2. If the dedicated key is compromised: delete it in the cadenza Resend account and create a new one. The app's Resend key is unaffected because it is separate.
3. No database or code rollback.

## Edge cases

- **Confirm email off:** if Supabase "Confirm email" is disabled, `signUp` sends no confirmation email. A signup test would then prove nothing. Use a password reset for a QA user, or check the setting first.
- **Portal has no forgot password:** only the technician app can request a reset. An office user who forgets their portal password has no self-service reset today. Out of scope. Mention it to Gabriel as a possible follow-up.
- **Hard-coded English toast:** the portal register success toast "Registration successful! Please check your email to verify your account." is not translated (en/es parity gap). Out of scope. Small follow-up.
- **Technician reset deep link:** `redirectTo` is a `cadenza://` link. It must be in Supabase's redirect allow-list, or the link in the email falls back to the Site URL. Not changed here. Check it during the test.
- **Shared Supabase project:** one SMTP setting for Development and Production.
- **Quota shared with app mail:** a burst of report or digest emails could use up a Free-plan daily cap and block Auth emails.
- **Receiving enabled** on `hello.cadenzaops.com` in the cadenza account: inbound mail also counts toward the Resend quota.
- **Old setup docs:** `docs/setup/setup-supabase.md` still mentions an old Supabase project URL. Ignore it for this ticket.

## Preguntas abiertas para Gabriel

1. **Can you check Supabase → Authentication → Emails → SMTP Settings and share a screenshot with the password hidden (or write: custom SMTP on/off, host, port, sender email, sender name)?**
   **Recommendation:** Yes, this is the first step. It is the only way to meet the ticket's first DoD item, because the connectors don't expose it.

2. **If Auth uses the built-in service or the older Resend account: switch to Resend SMTP with a key from the cadenza account?**
   **Recommendation:** Yes. `hello.cadenzaops.com` is verified there and failed in the older account. You make the change yourself, after your OK.

3. **Which sender for Auth emails?**
   **Recommendation:** `Cadenza <accounts@hello.cadenzaops.com>`. It keeps account-security emails separate from billing (`billing@`), reports (`reports@`), and digest (`notifications@`), on the same verified domain, at no extra cost. If you prefer one sender for everything, use the billing sender `Cadenza <billing@hello.cadenzaops.com>`.

4. **Use a dedicated Resend API key for Supabase SMTP, separate from the app's Vercel `RESEND_API_KEY`?**
   **Recommendation:** Yes. Name it `supabase-auth-smtp`, Sending access, restricted to `hello.cadenzaops.com` if Resend allows. You create it in the cadenza account and type it into Supabase yourself.

5. **Which test for the delivery check?**
   **Recommendation:** A **signup confirmation** for a new QA address (for example a `qa-billing-…@cadenzaops.com` alias, or Resend's test inbox `delivered@resend.dev`), or a **password reset for a QA user**. Never a real user's reset. Check the result in the cadenza Resend account's Emails list.

6. **Templates and language: paste the branded Confirm signup template, add a branded Reset password template, and make them bilingual (en + es)?**
   **Recommendation:** Paste the existing branded Confirm signup template. Add a matching Reset password template. Make both bilingual (English first, Spanish below) in one email, because Supabase templates cannot switch language per user without a Send Email hook (code, out of scope).

7. **Auth email rate limit: keep 30 per hour (Supabase default with custom SMTP)?**
   **Recommendation:** Yes. Current signup volume is far below that.

8. **Is the app's Vercel `RESEND_API_KEY` out of scope here?**
   **Recommendation:** Yes, out of scope. It was last updated before the cadenza Resend account existed, so it may still be an older-account key. Handle it as a separate follow-up under the same rule.

## AC → test traceability

| AC | Test / evidence |
|----|-----------------|
| AC-1 | Gabriel's masked screenshot or written confirmation, recorded in Jira (no secrets) |
| AC-2, AC-3 | Same screenshot. Resend cadenza → API keys shows the key name used for SMTP |
| AC-4 | Controlled test send: the received email's headers (From, DKIM domain `hello.cadenzaops.com`) + the cadenza Resend Emails list "delivered" |
| AC-5 | Test send to a non-team QA address succeeds. Rate Limits page shows ≥ 30/hour |
| AC-6 | Review / grep of the docs branch, Jira comment, and screenshots for key-like strings |
| AC-7 | `git diff --stat origin/develop` shows only `specs/KAN-161-supabase-auth-smtp/*` (and optionally a `docs/` runbook) |
| AC-8 | Runbook section "Rollback" reviewed by Gabriel |
| AC-UX-1 | No navigation diff. `Navigation.test.tsx` unchanged |
| AC-UX-2…5 | Visual check of the received test email (sender, branding, language) |

No automated tests or E2E video are planned: this is dashboard configuration, not app code. If Gabriel wants visual proof, the test email can be screenshotted (recipient hidden).

## As built

Code scope only (approved by Gabriel via Cadenza, 8 Dec 2026). Templates and docs in the repo; **no** Supabase Auth/SMTP/dashboard
change, no Resend key, no Vercel env change, no email sent by this ticket.

- **What shipped:** branded bilingual Supabase Auth email templates (Confirm signup + Reset password) under `supabase/templates/`, plus the apply guide `docs/setup/supabase-auth-email-templates.md`.
  - Confirm signup — subject `supabase/templates/confirm-signup.subject.txt` (`Confirm your Cadenza account / Confirma tu cuenta de Cadenza`), body `supabase/templates/confirm-signup.html`.
  - Reset password — subject `supabase/templates/reset-password.subject.txt` (`Reset your Cadenza password / Restablece tu contraseña de Cadenza`), body `supabase/templates/reset-password.html`.
  - Variables: `{{ .ConfirmationURL }}`, `{{ .Email }}`. Tables + inline styles, Outlook VML button, mobile media query. Same look as `docs/branding/email-confirm-signup.html` (linen, ink, brass). ADR-007.
  - Accessibility: button brand dark teal `#0E7490` (white text 5.4:1); footer `#475569`.
  - Previews: `supabase/templates/previews/{confirm-signup,reset-password}-{desktop,mobile}.png` (+ `.preview.html`). Chromium 800 px / 375 px; no horizontal scroll.
- **Guide:** `docs/setup/supabase-auth-email-templates.md` — paste into Supabase → Authentication → Emails → Templates, target SMTP setting names only, controlled test send, rollback.
- **PRs / commits:**
  - Feature: [#117](https://github.com/AGASocial/caicos-pool-service/pull/117) squash `eff00b0` → `develop` (8 Dec 2026).
  - Release: [#119](https://github.com/AGASocial/caicos-pool-service/pull/119) merge `a5b178a` → `main` (9 Dec 2026). Release also carried already-approved `docs(KAN-272): As built` (#116 / `c3b1ff4`).
- **Production deploy:** Vercel `cadenza.app` `dpl_AmUmopAzvtxTh1oAdzjdKsHC7Tja` → **Ready** (aliases include `admin.cadenzaops.com`). `cadenza.web` `dpl_DTsXE3vJCMwRrv2akrAiCW2RpTLm` → **Ready**. Smoke (9 Dec 2026): `/es/auth/login` HTTP 200; `/api/billing/plans` HTTP 200 JSON.
- **Not done (Gabriel, dashboard, after his OK):** enable/paste SMTP + templates in Supabase, controlled test send. No migration; no Vercel env change.
- **Known limitation (scoped to [KAN-278](https://agasocial.atlassian.net/browse/KAN-278)):** after the user clicks Confirm / Reset, Supabase can land on the Site URL with the session in the **URL fragment** (`#access_token=…`). The portal does not consume that fragment yet, so the user is not signed in / cannot set a new password from the email link alone. KAN-278 owns the shared callback + portal forgot-password flow. KAN-279 owns the hard-coded English register toast.
- **Jira:** https://agasocial.atlassian.net/browse/KAN-161
