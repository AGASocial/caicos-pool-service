/**
 * Voice-notes model factory (KAN-203).
 * Models route through Vercel AI Gateway via plain `provider/model` ids;
 * ids are overridable by env.
 */

import { isEnvFlagEnabled } from '@/lib/env-flag';

export const DEFAULT_TRANSCRIPTION_MODEL = 'openai/gpt-transcribe';
export const DEFAULT_CLASSIFIER_MODEL = 'openai/gpt-oss-20b';

export function getTranscriptionModelId(): string {
  return (
    process.env.VOICE_NOTES_TRANSCRIPTION_MODEL?.trim() ||
    DEFAULT_TRANSCRIPTION_MODEL
  );
}

export function getClassifierModelId(): string {
  return (
    process.env.VOICE_NOTES_CLASSIFIER_MODEL?.trim() || DEFAULT_CLASSIFIER_MODEL
  );
}

/** Gateway model id string (the AI SDK resolves it through AI Gateway). */
export function getTranscriptionModel(): string {
  return getTranscriptionModelId();
}

/** Gateway model id string (the AI SDK resolves it through AI Gateway). */
export function getClassifierModel(): string {
  return getClassifierModelId();
}

/**
 * Live AI calls need Gateway auth: AI_GATEWAY_API_KEY, or VERCEL_OIDC_TOKEN
 * (set on Vercel deployments and by `vercel env pull`). Never includes values.
 */
export function assertVoiceNotesGatewayAuth(): void {
  if (isVoiceNotesFakeProvider()) return;
  const hasKey = Boolean(process.env.AI_GATEWAY_API_KEY?.trim());
  const hasOidc = Boolean(process.env.VERCEL_OIDC_TOKEN?.trim());
  if (hasKey || hasOidc) return;
  throw new Error(
    'Voice-notes AI Gateway auth missing: set AI_GATEWAY_API_KEY or VERCEL_OIDC_TOKEN ' +
      '(locally run `vercel env pull --environment=development`). ' +
      'GROQ_API_KEY is no longer used.',
  );
}

export function isVoiceNotesAiEnabled(): boolean {
  return isEnvFlagEnabled(process.env.VOICE_NOTES_AI_ENABLED);
}

/** Stub provider for E2E / unit tests — never in production. */
export function isVoiceNotesFakeProvider(): boolean {
  return (
    process.env.NODE_ENV !== 'production' &&
    process.env.VOICE_NOTES_FAKE_PROVIDER?.trim() === '1'
  );
}
