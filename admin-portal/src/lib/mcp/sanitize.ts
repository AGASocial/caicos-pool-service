/**
 * Strip secrets (gate_code, etc.) from MCP tool outputs. Never trust nested shapes.
 */

const SECRET_KEYS = new Set([
  'gate_code',
  'gateCode',
  'access_code',
  'accessCode',
  'encrypted_storage_key',
  'encryptedStorageKey',
]);

export function stripSecrets<T>(value: T): T {
  return stripValue(value) as T;
}

function stripValue(value: unknown): unknown {
  if (value == null) return value;
  if (Array.isArray(value)) return value.map(stripValue);
  if (typeof value !== 'object') return value;

  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEYS.has(key)) continue;
    out[key] = stripValue(child);
  }
  return out;
}

/** Assert helper for tests: true when no secret key appears anywhere. */
export function containsSecretKey(value: unknown): boolean {
  if (value == null) return false;
  if (Array.isArray(value)) return value.some(containsSecretKey);
  if (typeof value !== 'object') return false;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (SECRET_KEYS.has(key)) return true;
    if (containsSecretKey(child)) return true;
  }
  return false;
}
