/**
 * Maps a failed `POST /api/ops-agent/chat` (surfaced by `useChat` as an Error whose message is
 * the response body) onto the UI state to show.
 */
export type OpsAgentErrorKind = 'capReached' | 'signedOut' | 'forbidden' | 'disabled' | 'generic';

export function classifyOpsAgentError(error: Error | undefined | null): OpsAgentErrorKind | null {
  if (!error) return null;
  let code: string | undefined;
  try {
    const parsed = JSON.parse(error.message) as { code?: unknown };
    if (typeof parsed.code === 'string') code = parsed.code;
  } catch {
    // Not JSON (network failure, 5xx HTML): generic error.
  }
  switch (code) {
    case 'OPS_AGENT_CAP_REACHED':
      return 'capReached';
    case 'UNAUTHORIZED':
      return 'signedOut';
    case 'FORBIDDEN':
      return 'forbidden';
    case 'OPS_AGENT_DISABLED':
      return 'disabled';
    default:
      return 'generic';
  }
}

export const OPS_AGENT_ERROR_MESSAGE_KEY: Record<OpsAgentErrorKind, string> = {
  capReached: 'opsAgent_capReached',
  signedOut: 'opsAgent_signedOut',
  forbidden: 'opsAgent_forbidden',
  disabled: 'opsAgent_disabled',
  generic: 'opsAgent_error',
};
