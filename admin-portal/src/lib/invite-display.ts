/**
 * Shared invite role + expiry display helpers (KAN-290).
 * Keep Team pending list and invite success card in sync.
 */

export type InviteRoleKey = 'technician' | 'admin' | 'operations';

export const INVITE_ROLE_TRANSLATION_KEYS: Record<InviteRoleKey, string> = {
  admin: 'roleAdmin',
  operations: 'roleOperations',
  technician: 'roleTechnician',
};

export function normalizeInviteRole(role: string | undefined): InviteRoleKey {
  if (!role) return 'technician';
  const r = role.toLowerCase();
  if (r === 'admin' || r === 'operations') return r;
  return 'technician';
}

export function inviteRoleTranslationKey(role: string | undefined): string {
  return INVITE_ROLE_TRANSLATION_KEYS[normalizeInviteRole(role)];
}

/** Format invite expiry with app locale; month:short avoids M/D vs D/M ambiguity. */
export function formatInviteExpiry(iso: string, locale: string): string {
  return new Date(iso).toLocaleDateString(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Civil-day offset used by POST /api/invite-codes. */
export function computeInviteExpiresAt(from: Date, expiresInDays: number): Date {
  const expiresAt = new Date(from.getTime());
  expiresAt.setDate(expiresAt.getDate() + expiresInDays);
  return expiresAt;
}
