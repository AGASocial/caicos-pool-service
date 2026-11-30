import {
  canUseOpsAgent,
  DEFAULT_OPS_AGENT_MODEL,
  getOpsAgentCapOverrideUsd,
  getOpsAgentModelId,
  isFakeProviderEnabled,
  isOpsAgentEnabled,
} from '../config';

describe('ops-agent config', () => {
  it('AC-3: the flag is off unless 1 / true / yes', () => {
    expect(isOpsAgentEnabled({})).toBe(false);
    expect(isOpsAgentEnabled({ OPS_AGENT_ENABLED: '' })).toBe(false);
    expect(isOpsAgentEnabled({ OPS_AGENT_ENABLED: '0' })).toBe(false);
    expect(isOpsAgentEnabled({ OPS_AGENT_ENABLED: 'false' })).toBe(false);
    expect(isOpsAgentEnabled({ OPS_AGENT_ENABLED: 'on' })).toBe(false);
    for (const value of ['1', 'true', 'TRUE', 'yes', ' Yes ']) {
      expect(isOpsAgentEnabled({ OPS_AGENT_ENABLED: value })).toBe(true);
    }
  });

  it('AC-1: only owner, admin and operations are office roles', () => {
    expect(canUseOpsAgent('owner')).toBe(true);
    expect(canUseOpsAgent('admin')).toBe(true);
    expect(canUseOpsAgent('operations')).toBe(true);
    expect(canUseOpsAgent('technician')).toBe(false);
    expect(canUseOpsAgent(null)).toBe(false);
    expect(canUseOpsAgent(undefined)).toBe(false);
  });

  it('AC-8: defaults to the Gateway haiku model and accepts OPS_AGENT_MODEL', () => {
    expect(DEFAULT_OPS_AGENT_MODEL).toBe('anthropic/claude-haiku-5.5');
    expect(getOpsAgentModelId({})).toBe('anthropic/claude-haiku-5.5');
    expect(getOpsAgentModelId({ OPS_AGENT_MODEL: 'openai/gpt-oss-120b' })).toBe('openai/gpt-oss-120b');
    expect(getOpsAgentModelId({ OPS_AGENT_MODEL: 'llama-3' })).toBe('anthropic/claude-haiku-5.5');
  });

  it('parses the optional cap override and ignores bad values', () => {
    expect(getOpsAgentCapOverrideUsd({})).toBeNull();
    expect(getOpsAgentCapOverrideUsd({ OPS_AGENT_MONTHLY_CAP_USD: '12.5' })).toBe(12.5);
    expect(getOpsAgentCapOverrideUsd({ OPS_AGENT_MONTHLY_CAP_USD: '0' })).toBe(0);
    expect(getOpsAgentCapOverrideUsd({ OPS_AGENT_MONTHLY_CAP_USD: 'abc' })).toBeNull();
    expect(getOpsAgentCapOverrideUsd({ OPS_AGENT_MONTHLY_CAP_USD: '-3' })).toBeNull();
  });

  it('the fake provider is local-only: never in production builds or on Vercel prod/preview', () => {
    const on = { OPS_AGENT_FAKE_PROVIDER: '1' };
    expect(isFakeProviderEnabled({ ...on, NODE_ENV: 'development' })).toBe(true);
    expect(isFakeProviderEnabled({ ...on, NODE_ENV: 'test' })).toBe(true);
    expect(isFakeProviderEnabled({ NODE_ENV: 'development' })).toBe(false);
    expect(isFakeProviderEnabled({ ...on, NODE_ENV: 'production' })).toBe(false);
    expect(isFakeProviderEnabled({ ...on, NODE_ENV: 'development', VERCEL_ENV: 'production' })).toBe(false);
    expect(isFakeProviderEnabled({ ...on, NODE_ENV: 'development', VERCEL_ENV: 'preview' })).toBe(false);
    expect(isFakeProviderEnabled({ ...on, NODE_ENV: 'development', VERCEL_ENV: 'development' })).toBe(true);
  });
});
