# KAN-69 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-69

> Status: **PO-reviewed — pending Gabriel's approval for code.** Docs-only on this branch. **Never commit or print the secret value.**

## Docs (this branch)

- [x] Inventory Playwright headers, `e2e-qa.yml`, GitHub secret **name** present
- [x] Spec / plan / decisions / tasks
- [x] PO answers recorded (questions 1–5; ADR-004..008), AC-6..8 added
- [ ] **Gabriel approves `spec.md`** (final go for code)

## Implementation (only after approval)

- [ ] Gabriel: confirm in the Vercel UI that the bypass is still valid (verify only, **no rotation**; value never shared)
- [ ] Docs: leak response in `docs/QA.md` — no scheduled rotation; on suspected leak: Vercel → GitHub → re-run E2E; one bypass for previews/QA; don’t touch prod
- [ ] Verify protected-preview E2E without Vercel login wall
- [ ] Fill As built (confirmation noted, no value); close as docs + verification; set Built
- [ ] No migration; no menu items; no secret values in repo
