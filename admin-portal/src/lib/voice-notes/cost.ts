/**
 * Cost estimates for voice-note providers (Vercel AI Gateway list prices,
 * catalog 2026-11-29). Gateway STT bills actual audio seconds (no minimum).
 */

export type PricingEntry = {
  /** USD per second of audio (transcription) */
  audioUsdPerSecond?: number;
  /** USD per 1M input tokens */
  inputPer1M?: number;
  /** USD per 1M output tokens */
  outputPer1M?: number;
};

export const DEFAULT_PRICED_TRANSCRIPTION_MODEL = 'openai/gpt-transcribe';
export const DEFAULT_PRICED_CLASSIFIER_MODEL = 'openai/gpt-oss-20b';

export const VOICE_NOTES_PRICING: Record<string, PricingEntry> = {
  'openai/gpt-transcribe': { audioUsdPerSecond: 0.000075 },
  'openai/whisper-1': { audioUsdPerSecond: 0.0001 },
  'microsoft/mai-transcribe-2': { audioUsdPerSecond: 0.00002778 },
  'openai/gpt-oss-20b': {
    inputPer1M: 0.03,
    outputPer1M: 0.14,
  },
  'openai/gpt-oss-120b': {
    inputPer1M: 0.1,
    outputPer1M: 0.5,
  },
};

/** Gateway STT bills actual duration; no minimum. */
export function billedAudioSeconds(
  durationSeconds: number,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _modelId = DEFAULT_PRICED_TRANSCRIPTION_MODEL,
): number {
  return durationSeconds;
}

export function estimateTranscriptionCostUsd(
  durationSeconds: number,
  modelId = DEFAULT_PRICED_TRANSCRIPTION_MODEL,
): number {
  const pricing =
    VOICE_NOTES_PRICING[modelId] ??
    VOICE_NOTES_PRICING[DEFAULT_PRICED_TRANSCRIPTION_MODEL];
  const perSecond = pricing.audioUsdPerSecond ?? 0.000075;
  return billedAudioSeconds(durationSeconds, modelId) * perSecond;
}

export function estimateClassificationCostUsd(
  inputTokens: number,
  outputTokens: number,
  modelId = DEFAULT_PRICED_CLASSIFIER_MODEL,
): number {
  const pricing =
    VOICE_NOTES_PRICING[modelId] ??
    VOICE_NOTES_PRICING[DEFAULT_PRICED_CLASSIFIER_MODEL];
  const inRate = pricing.inputPer1M ?? 0.03;
  const outRate = pricing.outputPer1M ?? 0.14;
  return (inputTokens / 1_000_000) * inRate + (outputTokens / 1_000_000) * outRate;
}

export function roundUsd(value: number, decimals = 6): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}
