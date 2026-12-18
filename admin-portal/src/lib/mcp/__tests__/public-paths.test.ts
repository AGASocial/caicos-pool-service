import { isWellKnownPath } from '../public-paths';

describe('KAN-292 well-known discovery paths', () => {
  it('matches RFC 9728 and OpenAI challenge URLs', () => {
    expect(isWellKnownPath('/.well-known/oauth-protected-resource')).toBe(true);
    expect(isWellKnownPath('/.well-known/oauth-protected-resource/api/mcp')).toBe(true);
    expect(isWellKnownPath('/.well-known/openai-apps-challenge')).toBe(true);
    expect(isWellKnownPath('/.well-known')).toBe(true);
  });

  it('does not match locale-prefixed or unrelated paths', () => {
    expect(isWellKnownPath('/es/.well-known/oauth-protected-resource')).toBe(false);
    expect(isWellKnownPath('/es/.well-known/oauth-protected-resource/api/mcp')).toBe(false);
    expect(isWellKnownPath('/api/mcp')).toBe(false);
    expect(isWellKnownPath('/login')).toBe(false);
  });
});
