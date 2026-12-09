# KAN-161 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-161

> Status: **Built** — templates + guide on `main` / production (9 Dec 2026). SMTP paste and controlled test send remain Gabriel / dashboard.

## Docs (this branch)

- [x] Read the Jira ticket and its Definition of done
- [x] Read-only checks: repo Auth flows and senders, Resend domains in both connectors (cadenza: `hello.cadenzaops.com` verified; older account: failed), Vercel env **names** (`RESEND_API_KEY` present), Supabase auth/edge logs (no SMTP info, no recent Auth email requests)
- [x] Spec drafted (`spec.md`: what exists, Análisis UX previo with AC-UX-1..5, problem, scope, requirements, AC-1..8, configuration table, costs, credentials and key rule, rollback, edge cases, questions 1..8 with recommendations, AC → test traceability, As built)
- [x] Technical plan (`plan.md`)
- [x] Decision log (`decisions.md`: ADR-001..008, Accepted)
- [x] Tasks linked to KAN-161 (`tasks.md`)
- [x] Spec approved by Gabriel (code-scope templates via Cadenza, 8 Dec 2026; ADRs → Accepted)

## Code scope (shipped)

- [x] Branded bilingual Confirm signup + Reset password templates under `supabase/templates/`
- [x] Apply guide `docs/setup/supabase-auth-email-templates.md`
- [x] Feature PR [#117](https://github.com/AGASocial/caicos-pool-service/pull/117) → `develop` (`eff00b0`)
- [x] Release PR [#119](https://github.com/AGASocial/caicos-pool-service/pull/119) → `main` (`a5b178a`); production Ready
- [x] Fill **As built** in `spec.md`; add the KAN-161 row to `specs/README.md`

## Verification and configuration (Gabriel / dashboard — still open)

- [ ] Gabriel: Supabase → Authentication → Emails → SMTP Settings. Record masked: custom SMTP on/off, host, port, username, sender email, sender name. Also Confirm email on/off and the email rate limit (AC-1)
- [ ] Decide whether a change is needed (built-in service, older-account key, or wrong sender)
- [ ] With Gabriel's explicit OK: create a dedicated key in the cadenza Resend account and set Supabase SMTP to `smtp.resend.com:465`, username `resend`, sender on `hello.cadenzaops.com` (AC-2, AC-3)
- [ ] Paste branded Confirm signup / Reset password templates from the repo
- [ ] Controlled test send (QA mailbox only; never a real user's reset). Check From, DKIM, and the cadenza Resend Emails list (AC-4, AC-5)
- [ ] Clean up any QA user created for the test
- [ ] Secret scan of docs / Jira (AC-6); confirm no migration / Vercel env change (AC-7)
- [ ] Move Jira KAN-161 to Done (after dashboard steps, or close code scope and leave SMTP as a follow-up note)

## Follow-ups owned by other tickets or later approvals (not this one)

- App `RESEND_API_KEY` in Vercel: check which Resend account it belongs to and move it to the cadenza account if needed (standing rule).
- [KAN-278](https://agasocial.atlassian.net/browse/KAN-278): portal "Forgot password" + consume Auth session from redirect fragment.
- [KAN-279](https://agasocial.atlassian.net/browse/KAN-279): hard-coded English "check your email" toast.
