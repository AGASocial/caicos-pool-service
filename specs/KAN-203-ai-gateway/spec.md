# KAN-203 — Migrate voice-notes AI to Vercel AI Gateway

| Field | Value |
|-------|-------|
| **Jira** | https://agasocial.atlassian.net/browse/KAN-203 |
| **Status** | Built |
| **PR** | [#65](https://github.com/AGASocial/caicos-pool-service/pull/65) (develop), [#66](https://github.com/AGASocial/caicos-pool-service/pull/66) (main) |

> Privacy: no customer data in this file. Details in Jira.

## Problem

Voice-notes transcription and classification (KAN-165) call Groq directly with `@ai-sdk/groq` and `GROQ_API_KEY`. Cadenza AI should go through Vercel AI Gateway, authenticated with Vercel OIDC, so every model share one bill, one auth path, and no provider API keys in Vercel.

KAN-165 ADR-1 used Groq directly because the Gateway did not expose Groq transcription at the time. As of 2026-11-29 the Gateway does support Speech to Text via the AI SDK `transcribe` API, but the live catalog (`https://ai-gateway.vercel.sh/v1/models`) has no `groq/*` models. `groq/whisper-large-v3-turbo` is not available through the Gateway. Classification model `openai/gpt-oss-20b` is available.

Sources:

- https://vercel.com/docs/ai-gateway/modalities/speech-to-text
- https://vercel.com/docs/ai-gateway/authentication-and-byok
- Live catalog fetched 2026-11-29: 18 models with `type=transcription`


## UX analysis

This ticket is a backend provider migration. It does not add a screen, change navigation, or add an admin-portal menu item. The existing Voice notes UI stays as it is.

### User flow

1. The technician records a voice note on the job in the app and saves it (existing hold-to-record flow). The note uploads in the background.
2. In the admin portal, office staff open the job (Jobs → job detail). The Voice notes card is already on that page. The same card also appears in the property photo history for that visit.
3. While the cron transcribes and classifies the note, the card shows “Processing…”. If a signed URL exists, the audio player is already available.
4. On success the status is “Ready”, with the transcript and a Problem or Routine badge. Staff can correct the classification from the existing menu, including “Retry transcription” when the note failed or hit the cap.
5. This migration only changes the provider behind the cron (Groq → Vercel AI Gateway). `VOICE_NOTES_AI_ENABLED` stays off by default, so notes are not sent to the Gateway until Gabriel turns the switch on.

### Navigation

- Admin portal: Jobs → open a job → Voice notes card. Also embedded under a visit in property photo history.
- Technician app: existing recorder on the job screen.
- No new sidebar or menu item.

### Text wireframe (existing card, unchanged)

```
Voice notes                          [ Search transcripts… ] [Search]

  [Problem · Medium]  Ready   Language: es          [Correct classification ▾]
  [ audio player ]
  Transcript text…
  Short model reason

  Processing…
  [ audio player ]

  Transcription unavailable                         [Correct classification ▾]
  [ audio player ]                                  (menu includes Retry)

  Monthly AI cap reached — audio is still playable  [Correct classification ▾]
  [ audio player ]
```

### Empty, loading, and error states (existing, unchanged)

- Empty: “No voice notes for this job yet.”
- Loading the list: “Loading voice notes…”
- List or action error: inline error on the card (“Could not save correction”, “Could not retry transcription”, or a load failure).
- Failed transcription (after retries): “Transcription unavailable”. Audio stays playable. Staff can retry from the existing menu.
- Monthly cap: “Monthly AI cap reached — audio is still playable”. Audio stays playable. Retry remains available.
- Kill switch off: notes stay in the processing path and the cron does not call the Gateway. The office still sees “Processing…” until AI is enabled.
- AI enabled but Gateway auth missing (no OIDC and no `AI_GATEWAY_API_KEY`): the processor records a failure after retries; the office sees “Transcription unavailable”, same as any other provider error. The error stored on the note is secret-free.
- Technician app preview (play / discard / save) and the upload queue are unchanged.

## Scope

### In scope

- Route voice-notes transcription and classification through Vercel AI Gateway using the AI SDK.
- Default models: `openai/gpt-transcribe` (STT) and `openai/gpt-oss-20b` (classification). IDs remain overridable via env.
- Authenticate with Vercel OIDC (`VERCEL_OIDC_TOKEN`) on Vercel deployments. Local live checks use `vercel env pull --environment=development`. No `GROQ_API_KEY`.
- Keep the $5/month per-company cost cap and the `VOICE_NOTES_AI_ENABLED` kill switch (default off).
- Update cost estimates to Gateway list prices.
- Clear error when neither OIDC nor `AI_GATEWAY_API_KEY` is present (never print secret values).
- Remove `@ai-sdk/groq` from the voice-notes path, and from `admin-portal` dependencies if nothing else imports it.
- Unit tests with the Gateway mocked. Lint and `tsc`.
- SDD in this folder; PR to `develop`, then release to `main`.

### Non-goals

- Changing Vercel production environment variables (Gabriel sets or removes them).
- Turning `VOICE_NOTES_AI_ENABLED` on.
- The operations agent (KAN-201 / KAN-202).
- E2E against production, real customer charges, or live audio in CI.
- Changing the technician-app recorder, upload queue, or portal UI.

## Requirements

1. Transcription uses AI SDK `transcribe` with a Gateway model id (default `openai/gpt-transcribe`). Pass language hints `en` and `es` when the model supports them.
2. Classification uses AI SDK `generateText` / structured output with a Gateway model id (default `openai/gpt-oss-20b`).
3. Auth is OIDC or `AI_GATEWAY_API_KEY`. `GROQ_API_KEY` is not read. Missing auth fails with a clear, secret-free message that mentions `VERCEL_OIDC_TOKEN` / `AI_GATEWAY_API_KEY` and `vercel env pull`.
4. `VOICE_NOTES_AI_ENABLED` stays the kill switch and defaults off. The fake provider path for non-production tests is unchanged.
5. The per-company monthly cap remains $5. Notes over the cap stay stored and playable with `skipped_cap`.
6. Cost accounting uses Gateway list prices. `openai/gpt-transcribe` is billed per second of audio with no 10-second minimum. Classification uses Gateway token prices for `openai/gpt-oss-20b` ($0.03 / $0.14 per 1M).
7. Model IDs stay configurable via `VOICE_NOTES_TRANSCRIPTION_MODEL` and `VOICE_NOTES_CLASSIFIER_MODEL`.

## Acceptance criteria

- [x] **AC-1:** Voice-notes transcription calls AI SDK `transcribe` with a Gateway model id (default `openai/gpt-transcribe`), not `@ai-sdk/groq`. _(testable)_
- [x] **AC-2:** Voice-notes classification calls AI SDK `generateText` with a Gateway model id (default `openai/gpt-oss-20b`), not `@ai-sdk/groq`. _(testable)_
- [x] **AC-3:** The voice-notes path does not read `GROQ_API_KEY`. `@ai-sdk/groq` is removed from that path (and from `admin-portal` dependencies if unused). _(testable)_
- [x] **AC-4:** If `VOICE_NOTES_AI_ENABLED` is not a truthy value (`1` / `true` / `yes`, case-insensitive, trimmed) and the non-production fake provider is off, the processor does not call the Gateway. _(testable)_
- [x] **AC-5:** The $5/month per-company cap still marks notes `skipped_cap` without calling the Gateway. _(testable)_
- [x] **AC-6:** Cost estimates use Gateway pricing: `openai/gpt-transcribe` at $0.000075/s with no 10 s minimum; `openai/gpt-oss-20b` at $0.03 / $0.14 per 1M tokens. A 30 s note is about $0.00225 plus a negligible classification cost. _(testable)_
- [x] **AC-7:** When neither `VERCEL_OIDC_TOKEN` nor `AI_GATEWAY_API_KEY` is set, and the fake provider is off, the code throws a clear error that does not include secret values. _(testable)_
- [x] **AC-8:** Unit tests mock the Gateway / AI SDK; lint and `tsc` pass. Live checks, if any, use `vercel env pull` and QA tenants only.

## Data model & API

No schema or API contract changes. Existing cron, status machine (`uploaded` → `transcribing` → `classifying` → `done` / `skipped_cap` / `failed`), and `cadenza_job_voice_notes` cost columns stay as they are. `providers` JSON continues to store the model ids actually used.

## Edge cases

- Empty / silent transcript: still classified as routine locally, with no classification model call.
- Fake provider (`VOICE_NOTES_FAKE_PROVIDER=1` in non-production): no Gateway call and no auth requirement.
- Cron on Vercel: OIDC is injected automatically; no `AI_GATEWAY_API_KEY` required in production if OIDC is on.
- Audio formats: default STT model `openai/gpt-transcribe` (not `microsoft/mai-transcribe-2`, which the Gateway docs say rejects WebM and MP4).
- If develop moves under a parallel worktree, rebase this branch before opening or updating the PR.

## AC → test traceability

| AC | Test file / name |
|----|------------------|
| AC-1 | `admin-portal/src/lib/voice-notes/__tests__/` — transcription uses Gateway model id |
| AC-2 | `admin-portal/src/lib/voice-notes/__tests__/classify.test.ts` — classifier uses Gateway model id |
| AC-3 | factory / dependency tests or assertions that Groq is unused |
| AC-4 | `admin-portal/src/lib/voice-notes/__tests__/kill-switch.test.ts` |
| AC-5 | `admin-portal/src/lib/voice-notes/__tests__/process.test.ts` and `cap.test.ts` |
| AC-6 | `admin-portal/src/lib/voice-notes/__tests__/cost.test.ts` |
| AC-7 | new or extended unit test for missing Gateway auth |
| AC-8 | `npm test` (unit), `npm run lint`, `npx tsc --noEmit` in `admin-portal` |

## As built

- **What shipped:** Voice-notes transcription and classification now go through Vercel AI Gateway with the AI SDK (`transcribe` / `generateText` and plain `provider/model` ids). `@ai-sdk/groq` and `GROQ_API_KEY` are no longer used. Defaults are `openai/gpt-transcribe` (with `en`/`es` language hints) and `openai/gpt-oss-20b`. Auth is Vercel OIDC (`VERCEL_OIDC_TOKEN`) or `AI_GATEWAY_API_KEY`, with a secret-free error when both are missing. The $5/month per-company cap and `VOICE_NOTES_AI_ENABLED` (default off) are unchanged. Cost estimates use Gateway list prices (no 10-second STT minimum). No database migration. No new admin-portal menu item; the existing job Voice notes card is unchanged.
- **PR:** [#65](https://github.com/AGASocial/caicos-pool-service/pull/65) → `develop`; [#66](https://github.com/AGASocial/caicos-pool-service/pull/66) → `main` (`f8fb644`).
- **Production:** Vercel deploy `dpl_3CZX9cTRdAwgFjsYsngPJvRMczbu` READY on `admin.cadenzaops.com`. Inspector: https://vercel.com/agasocial/cadenza.app/3CZX9cTRdAwgFjsYsngPJvRMczbu
- **Smoke (2026-11-29, America/Chicago):** `GET /login` → 200 (login form); `GET /api/billing/plans` → 200 (6 plans).
- **Jira:** https://agasocial.atlassian.net/browse/KAN-203
- **Notes / deltas from this spec:**
  - `groq/whisper-large-v3-turbo` is not in the Gateway catalog (confirmed 2026-11-29); shipped default STT is `openai/gpt-transcribe` per ADR-002.
  - A first lockfile edit dropped `next-intl`'s nested `@swc/helpers@0.5.24` and broke CI `npm ci` on Node 20; that entry was restored.
  - The original ship (#65/#66, deploy `dpl_3CZX9cTRdAwgFjsYsngPJvRMczbu`) did not change Production env vars. Cadenza later set Production `VOICE_NOTES_AI_ENABLED=true` plus the two model overrides and redeployed `dpl_GvP1MzF9eD2jmfZamjNwRRVuy7d6` (READY). `GROQ_API_KEY` never existed in the project, so the earlier instruction to remove it was incorrect and should be ignored.
  - Follow-up: `VOICE_NOTES_AI_ENABLED` is parsed by the shared helper `isEnvFlagEnabled` and is on for `1` / `true` / `yes` (case-insensitive, trimmed). KAN-154 `MONDAY_DIGEST_ENABLED` already accepted those values and now uses the same helper. `OPS_AGENT_ENABLED` (KAN-202) is not on develop/main yet; when it lands it should use `isEnvFlagEnabled`. No Vercel env changes and no migrations in this follow-up.
  - Confirm AI Gateway is enabled for the team and OIDC is on for project `cadenza.app`. `AI_GATEWAY_API_KEY` is not required on Vercel if OIDC works. Optional overrides: `VOICE_NOTES_TRANSCRIPTION_MODEL`, `VOICE_NOTES_CLASSIFIER_MODEL`.
- **Follow-up (flag parser):** PR [#71](https://github.com/AGASocial/caicos-pool-service/pull/71), SHA `f7e05cf`, deploy `dpl_7MP2g3uYU2heq9UfUB2sWyH4baRn`.
