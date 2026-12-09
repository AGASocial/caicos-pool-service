# KAN-69 — Tasks

Jira: https://agasocial.atlassian.net/browse/KAN-69

> Status: **Proposed — awaiting Gabriel's approval.** Docs-only on this branch. **Never commit or print the secret value.**

## Docs (this branch)

- [x] Inventory Playwright headers, `e2e-qa.yml`, GitHub secret **name** present
- [x] Spec / plan / decisions / tasks
- [ ] **Gabriel approves `spec.md`** (questions 1–5)

## Implementation (only after approval)

- [ ] Gabriel: confirm/rotate Vercel Automation Bypass (note: QA Playwright)
- [ ] Gabriel: ensure GitHub secret matches (update only if rotating)
- [ ] Docs: rotation + revocation + leak response in `docs/QA.md`
- [ ] Verify protected-preview E2E without Vercel login wall
- [ ] Fill As built; set Built
- [ ] No migration; no menu items; no secret values in repo
