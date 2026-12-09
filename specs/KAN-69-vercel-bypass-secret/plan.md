# KAN-69 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-69 |
| **Status** | Proposed |

Docs + Gabriel console verification. **No code required** unless header bugs appear.

## Approach

1. Gabriel confirms Vercel bypass + GitHub secret.
2. Expand `docs/QA.md` rotation/revocation.
3. Spot-check E2E on a protected preview.
4. Close ticket.

## Components

| Area | Change |
|------|--------|
| Vercel console | Gabriel verify/rotate |
| GitHub Secrets | Already present; update only on rotate |
| Playwright / workflow | No change expected |
| Docs | Rotation runbook |
| DB / UI | None |

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| Secret leaked in logs | Never echo; artifact scan; rotate |
| Rotate desync Vercel vs GH | Document ordered steps |
| Bypass sent to Stripe | Keep separate browser context without headers |

## Test plan

- PR E2E green against protected preview.
- Grep workflows for accidental `echo` of the secret name’s value.

## Rollout

- Docs PR after Gabriel confirms. No migration. Secret values never committed.
