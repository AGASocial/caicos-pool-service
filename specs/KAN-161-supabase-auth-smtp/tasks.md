# KAN-161 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-161

> Status: **Drafted — awaiting Gabriel's approval.** No code, no migration, no setting changes.

## Docs (this branch)

- [x] Read the Jira ticket and its Definition of done
- [x] Read-only checks: repo Auth flows and senders, Resend domains in both connectors (cadenza: `hello.cadenzaops.com` verified; older account: failed), Vercel env **names** (`RESEND_API_KEY` present), Supabase auth/edge logs (no SMTP info, no recent Auth email requests)
- [x] Spec drafted (`spec.md`: what exists, Análisis UX previo with AC-UX-1..5, problem, scope, requirements, AC-1..8, configuration table, costs, credentials and key rule, rollback, edge cases, questions 1..8 with recommendations, AC → test traceability, empty As built)
- [x] Technical plan (`plan.md`)
- [x] Decision log (`decisions.md`: ADR-001..008, Proposed)
- [x] Tasks linked to KAN-161 (`tasks.md`)
- [ ] Spec approved by Gabriel (answers to questions 1..8; ADRs → Accepted)

## Verification and configuration (only after approval; Gabriel does every secret step)

- [ ] Gabriel: Supabase → Authentication → Emails → SMTP Settings. Record masked: custom SMTP on/off, host, port, username, sender email, sender name. Also Confirm email on/off and the email rate limit (AC-1)
- [ ] Decide whether a change is needed (built-in service, older-account key, or wrong sender)
- [ ] With Gabriel's explicit OK: create a dedicated key in the cadenza Resend account and set Supabase SMTP to `smtp.resend.com:465`, username `resend`, sender on `hello.cadenzaops.com` (AC-2, AC-3)
- [ ] Optional: paste branded Confirm signup / Reset password templates (question 6)
- [ ] Controlled test send (QA mailbox only; never a real user's reset). Check From, DKIM, and the cadenza Resend Emails list (AC-4, AC-5)
- [ ] Clean up any QA user created for the test
- [ ] Write the runbook `docs/setup/supabase-auth-smtp.md` (setting names only, test steps, rollback) (AC-8)
- [ ] Secret scan of docs / Jira (AC-6); confirm no code or migration (AC-7)
- [ ] Fill **As built** in `spec.md`; add the KAN-161 row to `specs/README.md`; move Jira KAN-161 to Done

## Follow-ups owned by other tickets or later approvals (not this one)

- App `RESEND_API_KEY` in Vercel: check which Resend account it belongs to and move it to the cadenza account if needed (standing rule).
- Admin portal has no "Forgot password" screen.
- Portal register success toast is hard-coded in English.
