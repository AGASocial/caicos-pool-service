/**
 * Transcription via AI SDK transcribe through Vercel AI Gateway.
 */
import { transcribe } from 'ai';
import {
  assertVoiceNotesGatewayAuth,
  getTranscriptionModel,
  getTranscriptionModelId,
  isVoiceNotesFakeProvider,
} from './models';

export type TranscriptionResult = {
  text: string;
  language: string | undefined;
  durationInSeconds: number | undefined;
  modelId: string;
};

export async function transcribeVoiceNoteAudio(
  audio: Uint8Array | ArrayBuffer | Buffer,
  opts?: { model?: ReturnType<typeof getTranscriptionModel> },
): Promise<TranscriptionResult> {
  if (isVoiceNotesFakeProvider()) {
    return {
      text: 'Stub transcript: filter looked fine, all clear.',
      language: 'en',
      durationInSeconds: 12,
      modelId: 'fake-transcription',
    };
  }

  assertVoiceNotesGatewayAuth();

  const model = opts?.model ?? getTranscriptionModel();
  const modelId = getTranscriptionModelId();

  const result = await transcribe({
    model,
    audio,
    ...(modelId === 'openai/gpt-transcribe'
      ? { providerOptions: { openai: { languages: ['en', 'es'] } } }
      : {}),
  });

  return {
    text: result.text ?? '',
    language: result.language,
    durationInSeconds: result.durationInSeconds,
    modelId,
  };
}
