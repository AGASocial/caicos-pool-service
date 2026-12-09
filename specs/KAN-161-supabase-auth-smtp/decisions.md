# KAN-161 — Decision log

ADR-style entries. Chronological. All ADRs are **Accepted** (Gabriel approved the code-scope templates via Cadenza, 8 Dec 2026; shipped to production 9 Dec 2026).

---

## ADR-001: Scope is Supabase Auth SMTP configuration only

**Status:** Accepted

### Context

The app sends billing, report, and digest email through the Resend API with `RESEND_API_KEY` in Vercel. Supabase Auth sends its own emails (signup confirmation, password reset) through its SMTP setting. The ticket is about the Auth emails.

### Options

1. Only Supabase Auth SMTP.
2. Also rotate the app's Vercel `RESEND_API_KEY`.

### Decision

Option 1 (proposed). The app key is a separate follow-up under the same standing rule.

### Consequences

- Positive: small, low-risk, no code.
- Negative: the app may still use an older-account key until that follow-up.

---

## ADR-002: Provider is Resend SMTP in the cadenza Resend account

**Status:** Accepted

### Context

`hello.cadenzaops.com` is verified in the cadenza Resend account and failed in the older account (read-only check, 7 Dec 2026). The app already sends from `hello.cadenzaops.com` through Resend.

### Options

1. Resend SMTP (`smtp.resend.com:465`, username `resend`) with a cadenza-account key.
2. Supabase built-in email (2/hour, team members only).
3. Another SMTP provider (SES, Postmark…).
4. Supabase Send Email hook calling the Resend API (needs an Edge Function = code).

### Decision

Option 1 (proposed).

### Consequences

- Positive: one provider and one verified domain for all Cadenza mail. No extra cost at current volume.
- Negative: Auth and app mail share the Resend quota.

---

## ADR-003: Dedicated Resend API key for Supabase SMTP

**Status:** Accepted

### Context

The SMTP password is a Resend API key. If Auth and the app share one key, rotating it breaks both.

### Options

1. Dedicated key (suggested name `supabase-auth-smtp`), Sending access, restricted to `hello.cadenzaops.com` if possible.
2. Reuse the app's `RESEND_API_KEY`.

### Decision

Option 1 (proposed).

### Consequences

- Positive: independent rotation. Clear audit in Resend.
- Negative: one more key to track.

---

## ADR-004: Gabriel creates and enters every secret; verification is by masked screenshot

**Status:** Accepted

### Context

Standing rule: the Resend key is created in the cadenza account and set through masked fields by Gabriel, never pasted in chat and never taken from the Resend connector. The connectors cannot read Supabase SMTP settings.

### Options

1. Gabriel checks and changes the dashboards himself, and shares masked evidence.
2. The agent changes settings through APIs.

### Decision

Option 1 (proposed). No production SMTP change without Gabriel's explicit OK.

### Consequences

- Positive: no secret exposure.
- Negative: the ticket waits on Gabriel's dashboard access.

---

## ADR-005: Sender address

**Status:** Accepted

### Context

Existing app senders on the domain: `billing@`, `reports@`, `notifications@` (all `@hello.cadenzaops.com`), display name `Cadenza`.

### Options

1. `Cadenza <accounts@hello.cadenzaops.com>`: separate account-security sender.
2. `Cadenza <billing@hello.cadenzaops.com>`: reuse the billing sender.

### Decision

Option 1 (proposed). Same domain, no extra cost, and users can tell account emails from billing.

### Consequences

- Positive: clearer for users and for filtering in Resend.
- Negative: one more local part. Replies still go to the support address in the template footer.

---

## ADR-006: Controlled test send only

**Status:** Accepted

### Context

The ticket forbids using a real user's password reset as a test.

### Options

1. Signup confirmation for a new QA address, or password reset for a QA user.
2. Reset a real user.

### Decision

Option 1 (proposed). If "Confirm email" is off, use the QA password reset.

### Consequences

- Positive: no impact on real users.
- Negative: QA users must be cleaned up afterwards.

---

## ADR-007: Templates — branded, bilingual in one email

**Status:** Accepted

### Context

`docs/branding/email-confirm-signup.html` is branded but English only. Supabase templates cannot pick a language per user without a Send Email hook.

### Options

1. Branded Confirm signup + branded Reset password, bilingual (en then es) in one email.
2. Branded, English only.
3. Supabase defaults.

### Decision

Option 1 (proposed).

### Consequences

- Positive: consistent brand. Spanish-speaking technicians understand the email.
- Negative: slightly longer email.

---

## ADR-008: Keep the 30/hour Auth email rate limit

**Status:** Accepted

### Context

The built-in service allows 2 emails/hour. With custom SMTP, Supabase sets 30/hour by default, adjustable in Rate Limits.

### Options

1. Keep 30/hour.
2. Raise it.

### Decision

Option 1 (proposed).

### Consequences

- Positive: protects sender reputation.
- Negative: a large signup burst would be throttled. Unlikely at current volume.
