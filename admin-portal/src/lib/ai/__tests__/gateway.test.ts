import fs from 'fs';
import path from 'path';
import {
  estimateCostUsd,
  FALLBACK_GATEWAY_PRICING,
  isGatewayModelId,
  pricingForModel,
  resolveGatewayModelId,
} from '../gateway';

const DEFAULT = 'anthropic/claude-haiku-5.5';

describe('gateway helper (AC-8)', () => {
  it('accepts provider/model strings only', () => {
    expect(isGatewayModelId('anthropic/claude-haiku-5.5')).toBe(true);
    expect(isGatewayModelId('openai/gpt-oss-20b')).toBe(true);
    expect(isGatewayModelId('claude-haiku-5.5')).toBe(false);
    expect(isGatewayModelId('')).toBe(false);
    expect(isGatewayModelId(undefined)).toBe(false);
    expect(isGatewayModelId('a/b/c')).toBe(false);
  });

  it('resolves the override when valid and falls back to the default otherwise', () => {
    expect(resolveGatewayModelId('openai/gpt-oss-120b', DEFAULT)).toBe('openai/gpt-oss-120b');
    expect(resolveGatewayModelId('  openai/gpt-oss-120b  ', DEFAULT)).toBe('openai/gpt-oss-120b');
    expect(resolveGatewayModelId(undefined, DEFAULT)).toBe(DEFAULT);
    expect(resolveGatewayModelId('not-a-gateway-id', DEFAULT)).toBe(DEFAULT);
  });

  it('estimates cost from tokens, rounded up, and zero tokens cost zero', () => {
    expect(estimateCostUsd(DEFAULT, { inputTokens: 0, outputTokens: 0 })).toBe(0);
    expect(estimateCostUsd(DEFAULT, {})).toBe(0);
    // 1M in + 1M out at $1 / $5 = $6
    expect(estimateCostUsd(DEFAULT, { inputTokens: 1_000_000, outputTokens: 1_000_000 })).toBe(6);
    // 1 token still rounds up to a non-zero cent fraction
    expect(estimateCostUsd(DEFAULT, { inputTokens: 1 })).toBeGreaterThan(0);
  });

  it('prices unknown models conservatively', () => {
    expect(pricingForModel('someone/unknown-model')).toEqual(FALLBACK_GATEWAY_PRICING);
  });

  it('ops-agent and gateway modules never import @ai-sdk/groq or read provider keys', () => {
    const root = path.join(__dirname, '..', '..', '..');
    const files = [
      'lib/ai/gateway.ts',
      'app/api/ops-agent/chat/route.ts',
      'app/api/ops-agent/status/route.ts',
      ...fs
        .readdirSync(path.join(root, 'lib/ops-agent'))
        .filter((f) => f.endsWith('.ts'))
        .map((f) => `lib/ops-agent/${f}`),
    ];
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const source = fs.readFileSync(path.join(root, file), 'utf8');
      // Strip comments so documentation may name what is forbidden.
      const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(`${file}: ${/@ai-sdk\/groq/.test(code)}`).toBe(`${file}: false`);
      expect(`${file}: ${/GROQ_API_KEY/.test(code)}`).toBe(`${file}: false`);
      expect(`${file}: ${/AI_GATEWAY_API_KEY/.test(code)}`).toBe(`${file}: false`);
      expect(`${file}: ${/supabase-admin|supabaseAdmin|SERVICE_ROLE/.test(code)}`).toBe(`${file}: false`);
    }
  });
});
