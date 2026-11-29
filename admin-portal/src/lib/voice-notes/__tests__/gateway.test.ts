/**
 * @jest-environment node
 */

jest.mock('ai', () => ({
  generateText: jest.fn(),
  Output: { object: jest.fn((opts: unknown) => opts) },
  transcribe: jest.fn(),
}));

import { generateText, transcribe } from 'ai';
import { classifyTranscript } from '../classify';
import {
  assertVoiceNotesGatewayAuth,
  DEFAULT_CLASSIFIER_MODEL,
  DEFAULT_TRANSCRIPTION_MODEL,
  getClassifierModel,
  getTranscriptionModel,
} from '../models';
import { transcribeVoiceNoteAudio } from '../transcribe';

const mockTranscribe = transcribe as unknown as jest.Mock;
const mockGenerateText = generateText as unknown as jest.Mock;

const ENV_KEYS = [
  'AI_GATEWAY_API_KEY',
  'VERCEL_OIDC_TOKEN',
  'VOICE_NOTES_FAKE_PROVIDER',
  'VOICE_NOTES_TRANSCRIPTION_MODEL',
  'VOICE_NOTES_CLASSIFIER_MODEL',
] as const;

describe('voice-notes AI Gateway', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const k of ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    mockTranscribe.mockReset();
    mockGenerateText.mockReset();
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('uses Gateway model id strings by default', () => {
    expect(getTranscriptionModel()).toBe('openai/gpt-transcribe');
    expect(DEFAULT_TRANSCRIPTION_MODEL).toBe('openai/gpt-transcribe');
    expect(getClassifierModel()).toBe('openai/gpt-oss-20b');
    expect(DEFAULT_CLASSIFIER_MODEL).toBe('openai/gpt-oss-20b');
  });

  it('throws a clear auth error when Gateway auth is missing', async () => {
    expect(() => assertVoiceNotesGatewayAuth()).toThrow(/AI_GATEWAY_API_KEY/);
    expect(() => assertVoiceNotesGatewayAuth()).toThrow(/VERCEL_OIDC_TOKEN/);
    expect(() => assertVoiceNotesGatewayAuth()).toThrow(
      /vercel env pull --environment=development/,
    );
    expect(() => assertVoiceNotesGatewayAuth()).toThrow(
      /GROQ_API_KEY is no longer used/,
    );
    await expect(
      transcribeVoiceNoteAudio(new Uint8Array([1])),
    ).rejects.toThrow(/AI_GATEWAY_API_KEY/);
    await expect(classifyTranscript('pump is broken')).rejects.toThrow(
      /VERCEL_OIDC_TOKEN/,
    );
    expect(mockTranscribe).not.toHaveBeenCalled();
    expect(mockGenerateText).not.toHaveBeenCalled();
  });

  it('treats whitespace-only auth values as missing', () => {
    process.env.AI_GATEWAY_API_KEY = '   ';
    process.env.VERCEL_OIDC_TOKEN = ' ';
    expect(() => assertVoiceNotesGatewayAuth()).toThrow(/AI_GATEWAY_API_KEY/);
  });

  it('does not require auth for the fake provider', async () => {
    process.env.VOICE_NOTES_FAKE_PROVIDER = '1';
    expect(() => assertVoiceNotesGatewayAuth()).not.toThrow();
    const t = await transcribeVoiceNoteAudio(new Uint8Array([1]));
    expect(t.modelId).toBe('fake-transcription');
    expect(mockTranscribe).not.toHaveBeenCalled();
  });

  it('transcribes via the Gateway id with en/es language hints', async () => {
    process.env.VERCEL_OIDC_TOKEN = 'test-token';
    mockTranscribe.mockResolvedValue({
      text: 'hola',
      language: 'es',
      durationInSeconds: 4,
    });
    const audio = new Uint8Array([1, 2]);
    const result = await transcribeVoiceNoteAudio(audio);
    expect(mockTranscribe).toHaveBeenCalledWith({
      model: 'openai/gpt-transcribe',
      audio,
      providerOptions: { openai: { languages: ['en', 'es'] } },
    });
    expect(result).toEqual({
      text: 'hola',
      language: 'es',
      durationInSeconds: 4,
      modelId: 'openai/gpt-transcribe',
    });
  });

  it('omits openai language hints for other transcription models', async () => {
    process.env.AI_GATEWAY_API_KEY = 'test-key';
    process.env.VOICE_NOTES_TRANSCRIPTION_MODEL = 'openai/whisper-1';
    mockTranscribe.mockResolvedValue({ text: 'x' });
    await transcribeVoiceNoteAudio(new Uint8Array([1]));
    const arg = mockTranscribe.mock.calls[0][0];
    expect(arg.model).toBe('openai/whisper-1');
    expect(arg.providerOptions).toBeUndefined();
  });

  it('classifies via the Gateway id without groq provider options', async () => {
    process.env.AI_GATEWAY_API_KEY = 'test-key';
    mockGenerateText.mockResolvedValue({
      output: {
        category: 'problem',
        urgency: 'high',
        reason: 'leak',
        explanation: 'Pump leaking.',
      },
      usage: { inputTokens: 5, outputTokens: 7 },
    });
    const result = await classifyTranscript('Pump is leaking badly.');
    const arg = mockGenerateText.mock.calls[0][0];
    expect(arg.model).toBe('openai/gpt-oss-20b');
    expect(arg.providerOptions).toBeUndefined();
    expect(result).toMatchObject({
      category: 'problem',
      urgency: 'high',
      inputTokens: 5,
      outputTokens: 7,
      modelId: 'openai/gpt-oss-20b',
    });
  });
});
