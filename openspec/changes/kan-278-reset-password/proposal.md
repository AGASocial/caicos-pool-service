# Proposal: Portal "Forgot password", "Set new password" and a shared auth callback for email links

Jira: https://agasocial.atlassian.net/browse/KAN-278

Related: [KAN-161](https://agasocial.atlassian.net/browse/KAN-161) (branded bilingual Auth email templates, `supabase/templates/`), [KAN-279](https://agasocial.atlassian.net/browse/KAN-279) (hard-coded English "check your email" toast).

Approved by Gabriel on 10 Dec 2026, with the recommended answers to the open questions (see design.md).

## Why

Office users (owners and admins) have no self-service password reset in the admin portal. Only the technician app can request a reset email. Even when a reset or signup-confirmation link is clicked, the portal has nowhere to receive the session. Supabase returns implicit-flow tokens in the URL fragment (`#access_token=…`) on the Site URL root, and the middleware redirects to login before anything reads them. The user ends up signed out, and cannot set a new password.

## What Changes

- A "Forgot password?" link on the portal login form.
- A forgot-password screen `/[locale]/auth/forgot-password` backed by `POST /api/auth/forgot-password`. It always shows the same neutral confirmation, and the resend button unlocks after 60 s.
- A set-new-password screen `/[locale]/auth/reset-password` for the recovery session. After saving, the user is signed out and sent to login with a success banner.
- The existing `/[locale]/auth/callback` page and `/api/auth/callback` route become a shared callback for email links. They accept the fragment (implicit) format and the `token_hash` and `code` query formats, and route by link type: `recovery` goes to set-new-password, `signup` goes signed in to onboarding.
- The login page forwards a fragment that carries a session or an error to the callback, so links that fall back to the Site URL still work.
- en/es copy for every new string.

## Non-goals

- KAN-279 (English-only register toast) stays in its own ticket.
- No SMTP, Resend or email template changes.
- No technician app changes. Technicians who reset from the app are served by the portal set-new-password page.
- No change to the logged-in password change (`/api/user/password`).

## Capabilities

### New Capabilities

- `password-recovery`: Self-service password reset for portal users: request a reset link, and set a new password from that link.
- `auth-email-callback`: How the portal turns signup-confirmation and recovery email links into a session, and where it sends the user.

### Modified Capabilities

None. There are no main specs yet; this is the first OpenSpec change in Cadenza.

## Impact

- **Code:** `admin-portal` only. Login form, two new auth pages, a new API route, the client and server auth callbacks, and `messages/en.json` / `es.json`.
- **Database:** no migration. Supabase Auth already stores users and recovery tokens.
- **Settings (Gabriel, with his OK):** add the portal callback to the Supabase Auth Redirect URLs allow-list.
- **Cost:** $0/month. The emails already exist, and there are two small pages and one small API route.
- **Rollback:** revert the PR. Restore the allow-list if it was changed.
