# KAN-69 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-69 |
| **Status** | PO-reviewed — pending Gabriel's approval for code |

Docs + Gabriel console verification. **No code required** unless header bugs appear.

## Approach

1. Gabriel confirms in the Vercel UI that the bypass is still valid (**verify only, no rotation**); GitHub secret **name** already present.
2. Expand `docs/QA.md`: leak response (Vercel → GitHub → re-run E2E; no scheduled rotation), revocation, one bypass for previews/QA, don’t touch prod.
3. Spot-check E2E on a protected preview.
4. Close ticket as docs + verification.

## Components

| Area | Change |
|------|--------|
| Vercel console | Gabriel verifies only (no rotation, no prod changes) |
| GitHub Secrets | Already present; updated only on a suspected-leak rotation |
| Playwright / workflow | No change expected |
| Docs | Leak-response / revocation runbook (no scheduled rotation) |
| DB / UI | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Secret leaked in logs | Never echo; artifact scan; rotate |
| Rotate desync Vercel vs GH | Fixed order: Vercel → GitHub → re-run E2E; only on suspected leak |
| Bypass sent to Stripe | Keep separate browser context without headers |

## Test plan

- PR E2E green against protected preview.
- Grep workflows for accidental `echo` of the secret name’s value.

## Rollout

- Docs PR after Gabriel confirms the Vercel side. No migration. Secret values never committed.
