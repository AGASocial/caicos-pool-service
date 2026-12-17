/** Pure JWT claim helpers (no jose import — safe for Jest). */

export function extractClientId(payload: { client_id?: unknown } | Record<string, unknown>): string | null {
  const raw = payload.client_id;
  if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
  return null;
}
