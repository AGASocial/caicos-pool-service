# Supabase Auth email templates (branded, bilingual) — KAN-161

Repo-owned sources for the two Supabase Auth emails the product sends today: **Confirm signup** and **Reset password**.
Both are bilingual in one email, **English first, Spanish below** (ADR-007).

> Nothing in this repo applies these templates. There is no `config.toml` entry, no migration, and no automation.
> **Gabriel applies them by hand in the Supabase dashboard**, after his OK. No secrets belong in these files or in this doc.

## Files

| Template | Subject line (paste as-is) | HTML body | Previews |
|----------|----------------------------|-----------|----------|
| Confirm signup | `supabase/templates/confirm-signup.subject.txt` → `Confirm your Cadenza account / Confirma tu cuenta de Cadenza` | `supabase/templates/confirm-signup.html` | `supabase/templates/previews/confirm-signup-{desktop,mobile}.png` |
| Reset password | `supabase/templates/reset-password.subject.txt` → `Reset your Cadenza password / Restablece tu contraseña de Cadenza` | `supabase/templates/reset-password.html` | `supabase/templates/previews/reset-password-{desktop,mobile}.png` |

`supabase/templates/previews/*.preview.html` are the same bodies with the variables replaced by sample values
(`preview.user@example.com`, a placeholder `https://your-project.supabase.co/auth/v1/verify?token=PREVIEW-SAMPLE-TOKEN…`).
Open them in a browser to review. They are not for the dashboard.

Template variables used (Supabase Go templates): `{{ .ConfirmationURL }}` (button and copy-paste fallback) and `{{ .Email }}`.
Leave them exactly as written; Supabase fills them when it sends the email.

The older English-only `docs/branding/email-confirm-signup.html` is kept for reference and is superseded by
`supabase/templates/confirm-signup.html`.

## How to apply (Gabriel, dashboard, after approval)

1. Open **Supabase Dashboard → project → Authentication → Emails → Templates**.
2. Select **Confirm signup**.
   - **Subject heading:** paste the contents of `supabase/templates/confirm-signup.subject.txt`.
   - **Message body** (switch to the source/HTML view): replace the whole body with `supabase/templates/confirm-signup.html`.
   - Save.
3. Select **Reset password** and repeat with `reset-password.subject.txt` and `reset-password.html`. Save.
4. Optional check before saving: use the dashboard's **Preview** tab and compare it with the PNGs in `previews/`.

### Target SMTP settings (for Gabriel to enter himself; not changed by this PR)

| Setting | Value |
|---------|-------|
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | a **separate** Resend API key named `supabase-auth-smtp` (cadenza Resend account), created by Gabriel |
| Sender | `Cadenza <accounts@hello.cadenzaops.com>` |
| Auth email rate limit | 30 per hour |

### Controlled test send

Use a QA address only (never a real user's reset). Check the received email: sender `Cadenza <accounts@hello.cadenzaops.com>`,
bilingual subject, English block then Spanish block, working button, copy-paste link. Then check the cadenza Resend account →
**Emails** shows it as delivered. Clean up any QA user afterwards.

## Design notes (email-client safety)

- Table layout (`role="presentation"`), all styling inline; one small `<style>` block only for the mobile media query (progressive enhancement).
- 600 px container, single column; at ≤ 620 px padding shrinks and the button goes full width. No horizontal scroll at 375 px.
- Button: teal `#0E7490` (brand "dark teal"; white text 5.4:1, AA) table cell with a VML `v:roundrect` fallback for Outlook (desktop).
- Colors: linen `#FAF7F2` background, ink `#0F172A` header and headings, brass `#C7A85F` accents, body text `#475569`, footer `#475569` (contrast ≈ 7:1 on linen).
- No images: the wordmark is text, so the email looks right with images blocked.
- `<html lang="en">`; the Spanish block and the Spanish fallback line carry `lang="es"`. Brand name has `translate="no"`.
- `color-scheme: light only` to limit dark-mode color inversion.

## Rollback

Re-paste the previous template from the dashboard history (or Supabase defaults) in the same Templates screen. Nothing to roll back in code or the database.
