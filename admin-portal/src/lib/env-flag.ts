/**
 * Shared parser for on/off environment flags (KAN-154, KAN-203, and later KAN-202).
 *
 * Only `1`, `true` and `yes` enable the flag (any case, surrounding whitespace ignored).
 * Unset, empty, `0`, `false`, `off`, or any other value is off.
 */
export function isEnvFlagEnabled(value: string | null | undefined): boolean {
  const raw = value?.trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}
