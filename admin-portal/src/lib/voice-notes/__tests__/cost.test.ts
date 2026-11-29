/**
 * @jest-environment node
 */
import {
  billedAudioSeconds,
  estimateClassificationCostUsd,
  estimateTranscriptionCostUsd,
  roundUsd,
} from '../cost';

describe('voice-notes cost', () => {
  it('bills actual audio seconds with no minimum', () => {
    expect(billedAudioSeconds(3)).toBe(3);
    expect(billedAudioSeconds(10)).toBe(10);
    expect(billedAudioSeconds(30)).toBe(30);
  });

  it('estimates gpt-transcribe cost at $0.000075 per second', () => {
    expect(roundUsd(estimateTranscriptionCostUsd(30), 8)).toBe(
      roundUsd(30 * 0.000075, 8),
    );
    expect(roundUsd(estimateTranscriptionCostUsd(3), 8)).toBe(
      roundUsd(3 * 0.000075, 8),
    );
  });

  it('prices optional transcription models', () => {
    expect(
      roundUsd(estimateTranscriptionCostUsd(10, 'openai/whisper-1'), 8),
    ).toBe(roundUsd(10 * 0.0001, 8));
    expect(
      roundUsd(estimateTranscriptionCostUsd(10, 'microsoft/mai-transcribe-2'), 8),
    ).toBe(roundUsd(10 * 0.00002778, 8));
  });

  it('estimates classification cost for gpt-oss-20b', () => {
    const cost = estimateClassificationCostUsd(700, 200);
    const expected = (700 / 1_000_000) * 0.03 + (200 / 1_000_000) * 0.14;
    expect(roundUsd(cost, 8)).toBe(roundUsd(expected, 8));
  });

  it('estimates classification cost for gpt-oss-120b', () => {
    const cost = estimateClassificationCostUsd(1000, 1000, 'openai/gpt-oss-120b');
    expect(roundUsd(cost, 8)).toBe(
      roundUsd((1000 / 1_000_000) * 0.1 + (1000 / 1_000_000) * 0.5, 8),
    );
  });
});
