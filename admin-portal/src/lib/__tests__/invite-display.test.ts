/**
 * KAN-290 — invite role i18n + locale-aware expiry formatting.
 */
import en from '../../../messages/en.json';
import es from '../../../messages/es.json';
import {
  computeInviteExpiresAt,
  formatInviteExpiry,
  inviteRoleTranslationKey,
  normalizeInviteRole,
} from '../invite-display';

describe('normalizeInviteRole / inviteRoleTranslationKey', () => {
  it('maps known roles to translation keys', () => {
    expect(inviteRoleTranslationKey('technician')).toBe('roleTechnician');
    expect(inviteRoleTranslationKey('admin')).toBe('roleAdmin');
    expect(inviteRoleTranslationKey('operations')).toBe('roleOperations');
  });

  it('falls back unknown roles to technician', () => {
    expect(normalizeInviteRole(undefined)).toBe('technician');
    expect(normalizeInviteRole('owner')).toBe('technician');
    expect(inviteRoleTranslationKey('OWNER')).toBe('roleTechnician');
  });

  it('en/es keys exist for all invite roles (AC-1, AC-2)', () => {
    const enMap = en as unknown as Record<string, unknown>;
    const esMap = es as unknown as Record<string, unknown>;
    for (const key of ['roleTechnician', 'roleAdmin', 'roleOperations'] as const) {
      expect(typeof enMap[key]).toBe('string');
      expect(typeof esMap[key]).toBe('string');
    }
    expect(String(esMap.roleTechnician)).toMatch(/técnico/i);
  });
});

describe('formatInviteExpiry (AC-3)', () => {
  const iso = '2026-12-22T15:00:00.000Z';

  it('formats with app locale en vs es (month short, unambiguous)', () => {
    const enStr = formatInviteExpiry(iso, 'en');
    const esStr = formatInviteExpiry(iso, 'es');
    expect(enStr).not.toBe(esStr);
    // Avoid bare M/D/YYYY ambiguity like "2/3/2027"
    expect(enStr).not.toMatch(/^\d{1,2}\/\d{1,2}\/\d{4}$/);
    expect(esStr).not.toMatch(/^\d{1,2}\/\d{1,2}\/\d{4}$/);
    expect(enStr).toMatch(/2026/);
    expect(esStr).toMatch(/2026/);
  });

  it('includes day 22 for the fixed ISO', () => {
    expect(formatInviteExpiry(iso, 'en')).toMatch(/22/);
    expect(formatInviteExpiry(iso, 'es')).toMatch(/22/);
  });
});

describe('computeInviteExpiresAt (AC-4)', () => {
  it('stores ~7 days after creation for expires_in_days: 7', () => {
    const from = new Date('2026-12-15T12:00:00.000Z');
    const expires = computeInviteExpiresAt(from, 7);
    const days =
      (expires.getTime() - from.getTime()) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThanOrEqual(6);
    expect(days).toBeLessThanOrEqual(8);
    // Not ~50 days (reported 2027-02-03 from 2026-12-15)
    expect(days).toBeLessThan(40);
  });

  it('clamped-style callers still get 1 and 90 day offsets', () => {
    const from = new Date('2026-12-15T12:00:00.000Z');
    const one = computeInviteExpiresAt(from, 1);
    const ninety = computeInviteExpiresAt(from, 90);
    expect((one.getTime() - from.getTime()) / 86400000).toBeCloseTo(1, 0);
    expect((ninety.getTime() - from.getTime()) / 86400000).toBeCloseTo(90, 0);
  });
});
