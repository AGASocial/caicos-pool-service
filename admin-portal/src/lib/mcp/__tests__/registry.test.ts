import { assertV1Hints, MCP_V1_TOOL_HINTS, MCP_V1_TOOL_NAMES } from '@/lib/mcp/registry';

describe('KAN-292 MCP tool registry', () => {
  it('registers exactly eight v1 tools with names ≤64 chars', () => {
    expect(MCP_V1_TOOL_NAMES).toHaveLength(8);
    for (const name of MCP_V1_TOOL_NAMES) {
      expect(name.length).toBeLessThanOrEqual(64);
    }
  });

  it('marks every tool readOnly / non-destructive with openWorldHint set', () => {
    assertV1Hints();
    for (const name of MCP_V1_TOOL_NAMES) {
      const hints = MCP_V1_TOOL_HINTS[name];
      expect(hints.readOnlyHint).toBe(true);
      expect(hints.destructiveHint).toBe(false);
      expect(typeof hints.openWorldHint).toBe('boolean');
      expect(hints.title.length).toBeGreaterThan(0);
    }
  });
});
