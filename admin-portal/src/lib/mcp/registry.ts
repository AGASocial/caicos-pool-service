/**
 * KAN-292 v1 tool registry metadata (for tests / documentation).
 */

export const MCP_V1_TOOL_NAMES = [
  'list_jobs',
  'get_route',
  'search_customers',
  'get_customer',
  'list_technicians',
  'get_payroll_summary',
  'get_billing_summary',
  'get_service_reports',
] as const;

export type McpV1ToolName = (typeof MCP_V1_TOOL_NAMES)[number];

export type McpToolHints = {
  title: string;
  readOnlyHint: true;
  destructiveHint: false;
  openWorldHint: boolean;
};

export const MCP_V1_TOOL_HINTS: Record<McpV1ToolName, McpToolHints> = {
  list_jobs: {
    title: 'List jobs',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
  get_route: {
    title: 'Get technician route',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
  search_customers: {
    title: 'Search customers',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
  get_customer: {
    title: 'Get customer',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
  list_technicians: {
    title: 'List technicians',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
  get_payroll_summary: {
    title: 'Payroll summary',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
  get_billing_summary: {
    title: 'Billing summary',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
  get_service_reports: {
    title: 'Service reports',
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  },
};

export function assertV1Hints(): void {
  for (const name of MCP_V1_TOOL_NAMES) {
    const h = MCP_V1_TOOL_HINTS[name];
    if (h.readOnlyHint !== true) throw new Error(`${name}: readOnlyHint`);
    if (h.destructiveHint !== false) throw new Error(`${name}: destructiveHint`);
    if (typeof h.openWorldHint !== 'boolean') throw new Error(`${name}: openWorldHint`);
    if (name.length > 64) throw new Error(`${name}: name too long`);
  }
}
