# KAN-203 — Technical plan

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-203 |
| **Status** | Built |

## Approach

Keep the KAN-165 wrappers (`models.ts`, `transcribe.ts`, `classify.ts`, `cost.ts`, `process.ts`). Swap the Groq provider factory for plain Gateway model id strings. The installed `ai` package is already `^7.0.180` (Gateway transcription requires `ai` ≥ 7.0.31). Add `@ai-sdk/gateway` only if the code needs its exported provider; otherwise a `provider/model` string is enough because the AI SDK routes those through the Gateway by default.

## Components

| Area | Change |
|------|--------|
| DB / migrations | None |
| API / cron | Same cron. Model factory and auth check only. |
| Admin UI | None. No new menu item. Existing job Voice notes card (empty / loading / processing / failed / cap) is unchanged. |
| Mobile | None |
| Email / external | Replace Groq with Vercel AI Gateway. |

### Code changes

- `admin-portal/src/lib/voice-notes/models.ts`
  - `DEFAULT_TRANSCRIPTION_MODEL = 'openai/gpt-transcribe'`
  - `DEFAULT_CLASSIFIER_MODEL = 'openai/gpt-oss-20b'`
  - `getTranscriptionModel()` / `getClassifierModel()` return the Gateway model id string (or `gateway.transcriptionModel(...)` if a string is not accepted by `transcribe`).
  - New `assertVoiceNotesGatewayAuth()`: if fake provider is off, require `AI_GATEWAY_API_KEY` or `VERCEL_OIDC_TOKEN`. Throw a secret-free error otherwise.
- `transcribe.ts`: drop `providerOptions.groq`. For `openai/gpt-transcribe` pass `providerOptions.openai.languages = ['en', 'es']`. Call auth assert before a live `transcribe`.
- `classify.ts`: drop `providerOptions.groq`. Keep structured output. Call auth assert before a live `generateText`.
- `cost.ts`: replace Groq prices. Use per-second rates for Gateway STT. No 10 s minimum for `openai/gpt-transcribe`. Defaults must not still assume whisper turbo / Groq token rates.
- Tests: update cost expectations; add missing-auth test; mock `ai` `transcribe` / `generateText` rather than `@ai-sdk/groq`.
- Dependencies: remove `@ai-sdk/groq` from `admin-portal/package.json` if unused; `npm install` / lockfile in `admin-portal`.
- Docs: do not rewrite the historical KAN-165 ADRs in place except a one-line pointer to this ticket if useful.

## Risks & mitigations

| Risk | Mitigation |
|------|------------|
| `groq/whisper-large-v3-turbo` is not in the Gateway catalog | Default to `openai/gpt-transcribe`, which is in the catalog and is the official STT example. |
| STT cost rises vs Groq turbo (~6.75× for a 60 s note) | Still well under the $5 cap (~1,100 one-minute notes / company / month). Document for Gabriel. |
| `microsoft/mai-transcribe-2` is cheaper but rejects WebM/MP4 | Do not default to it. Technician recordings may use those containers. |
| OIDC missing locally or in cron | Clear error; production relies on project OIDC; local uses `vercel env pull`. Do not add production env vars. |
| Parallel worktrees (KAN-156 docs, KAN-157, KAN-202) move `develop` | Do not touch those worktrees; rebase this branch onto `origin/develop` before the PR. |
| AI SDK `transcribe` API shape | Confirm against installed `node_modules/ai/docs` after `npm ci --ignore-scripts`. Current Vercel docs use `transcribe({ model: 'openai/gpt-transcribe', audio })`. |

## Gateway pricing used (list prices, catalog 2026-11-29)

| Model | Pricing | 30 s note | 60 s note |
|-------|---------|-----------|-----------|
| `openai/gpt-transcribe` (default STT) | $0.000075 / second | $0.00225 | $0.0045 |
| `openai/whisper-1` (fallback option) | $0.0001 / second | $0.003 | $0.006 |
| `microsoft/mai-transcribe-2` (not default) | $0.00002778 / second | $0.00083 | $0.00167 |
| `openai/gpt-oss-20b` (classification) | $0.03 / $0.14 per 1M tokens | negligible (typically well under $0.0001) | same |

AI Gateway bills at provider list price with no Vercel markup (https://vercel.com/docs/ai-gateway/pricing). Previous Groq turbo STT was $0.04/hour (~$0.00067 / 60 s) with a 10 s minimum.

## Test plan

- Unit: cost, kill switch, cap, missing auth, mocked transcribe/classify.
- E2E: no new production E2E. Existing fake-provider e2e should still pass if touched.
- Live (optional, QA tenants only): `vercel env pull --environment=development` in the worktree; do not print tokens; do not use production companies.
- `npm run lint` and `npx tsc --noEmit` in `admin-portal`.

## Rollout

1. Merge to `develop`, then release to `main`. `--admin` only for the known Stripe webhook flakes.
2. Confirm Vercel production deploy is READY. Smoke `https://admin.cadenzaops.com/login` and `/api/billing/plans`.
3. Do **not** change production env vars. Give Gabriel this checklist:
   - Confirm AI Gateway is enabled for the team.
   - Confirm OIDC is enabled for project `cadenza.app` (so deploys get `VERCEL_OIDC_TOKEN`).
   - `VOICE_NOTES_AI_ENABLED` is on for `1` / `true` / `yes` (trimmed, case-insensitive); unset or any other value is off.
   - `GROQ_API_KEY` never existed in the project, so there is nothing to remove.
   - `AI_GATEWAY_API_KEY` is not required on Vercel if OIDC works. It is only needed for CI or local scripts without `vercel env pull`.
   - Optional overrides: `VOICE_NOTES_TRANSCRIPTION_MODEL=openai/gpt-transcribe`, `VOICE_NOTES_CLASSIFIER_MODEL=openai/gpt-oss-20b`.
