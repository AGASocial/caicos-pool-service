# KAN-203 — Decision log

ADR-style entries, chronological.

---

## ADR-001: Route voice-notes AI through Vercel AI Gateway

**Status:** Accepted

### Context

Gabriel decided that all Cadenza AI goes through Vercel AI Gateway. KAN-165 talks to Groq directly. KAN-165 ADR-1 already preferred the AI SDK but avoided the Gateway because it did not expose Groq transcription then.

### Options

1. Keep Groq direct for STT only, and send classification through the Gateway.
2. Move both STT and classification to the Gateway, picking Gateway-supported models.
3. Wait until Groq models appear in the Gateway catalog.

### Decision

Option 2. Gateway Speech to Text is supported as of the 2026-11-29 docs (`transcribe` in the AI SDK, REST `POST https://ai-gateway.vercel.sh/v4/ai/transcription-model`). Auth on Vercel is OIDC; no `GROQ_API_KEY`.

### Consequences

- Positive: one auth path, one bill, ready for the operations agent and later AI features.
- Negative / follow-ups: cannot keep `whisper-large-v3-turbo` until Groq is in the catalog. STT cost is higher (see ADR-002). _Follow-up:_ `GROQ_API_KEY` never existed in the Vercel project, so there is nothing to remove.

---

## ADR-002: Default STT model is `openai/gpt-transcribe`

**Status:** Accepted

### Context

The live Gateway catalog (2026-11-29, 522 models) contains zero `groq/*` ids and 18 transcription models. Voice notes are short field recordings in English or Spanish. The technician app may upload WebM or MP4/M4A.

### Options

1. `openai/gpt-transcribe` — official Gateway example; language hints `en`/`es`; $0.000075/s (~$0.00225 / 30 s, ~$0.0045 / 60 s).
2. `microsoft/mai-transcribe-2` — cheapest batch STT ($0.00002778/s) but Gateway docs say it rejects WebM and MP4.
3. `openai/whisper-1` — $0.0001/s, no language-hint story as clear as gpt-transcribe.
4. Keep a direct Groq STT call only.

### Decision

Option 1 as the default. Model id stays overridable via `VOICE_NOTES_TRANSCRIPTION_MODEL`. Do not default to option 2 because of container-format risk. Option 4 conflicts with the “all AI through the Gateway” decision.

### Consequences

- Positive: documented API, language hints, likely compatible with recorded app audio.
- Negative / follow-ups: about 6.75× the previous Groq turbo price for a 60 s note, still under the $5/month cap (~1,100 one-minute notes). Revisit if Groq STT lands on the Gateway or if a cheaper model is confirmed to accept the app’s audio containers.

---

## ADR-003: Classification stays on `openai/gpt-oss-20b`, via the Gateway

**Status:** Accepted

### Context

KAN-165 already uses this model for strict structured JSON (`problem` / `routine`). It is in the Gateway catalog.

### Options

1. `openai/gpt-oss-20b` through the Gateway ($0.03 / $0.14 per 1M tokens — cheaper than Groq direct $0.075 / $0.30).
2. A larger model (`openai/gpt-oss-120b`) as the new default.

### Decision

Option 1. Keep `VOICE_NOTES_CLASSIFIER_MODEL` as the escape hatch.

### Consequences

- Positive: same schema and prompts; slightly cheaper classification.
- Negative / follow-ups: none for this ticket.

---

## ADR-004: OIDC for auth; no production env-var edits by the agent

**Status:** Accepted

### Context

Standing rule: Gabriel pastes live production keys in Vercel himself. The AI SDK uses OIDC when `AI_GATEWAY_API_KEY` is unset on Vercel deployments. `vercel env pull` writes `VERCEL_OIDC_TOKEN` for local use.

### Options

1. Require an `AI_GATEWAY_API_KEY` in all environments.
2. Prefer OIDC on Vercel, allow `AI_GATEWAY_API_KEY` as a fallback for local/CI, and fail clearly when both are missing.

### Decision

Option 2. Never print token or key values. Do not add, change, or delete Vercel production env vars as part of this ticket. _Follow-up:_ `GROQ_API_KEY` never existed in the Vercel project, so there is nothing to remove.

### Consequences

- Positive: no new production secret to paste if OIDC is already on.
- Negative / follow-ups: local live checks need a linked project and a recent `vercel env pull` (OIDC tokens expire).
