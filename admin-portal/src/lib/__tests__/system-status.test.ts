/**
 * @jest-environment node
 */
import { messageForLocale, pickEffectiveStatus, type SystemStatusRow } from '../system-status';

function row(
  partial: Partial<SystemStatusRow> & Pick<SystemStatusRow, 'id' | 'severity'>,
): SystemStatusRow {
  return {
    active: true,
    message_en: 'EN',
    message_es: 'ES',
    link_url: null,
    starts_at: '2026-03-17T12:00:00.000Z',
    ends_at: null,
    ...partial,
  };
}

describe('pickEffectiveStatus', () => {
  it('prefers critical over warning/info', () => {
    const picked = pickEffectiveStatus([
      row({ id: '1', severity: 'info', starts_at: '2026-03-17T13:00:00.000Z' }),
      row({ id: '2', severity: 'critical', starts_at: '2026-03-17T11:00:00.000Z' }),
      row({ id: '3', severity: 'warning', starts_at: '2026-03-17T14:00:00.000Z' }),
    ]);
    expect(picked?.id).toBe('2');
  });

  it('breaks ties by newest starts_at', () => {
    const picked = pickEffectiveStatus([
      row({ id: 'old', severity: 'warning', starts_at: '2026-03-17T10:00:00.000Z' }),
      row({ id: 'new', severity: 'warning', starts_at: '2026-03-17T12:00:00.000Z' }),
    ]);
    expect(picked?.id).toBe('new');
  });
});

describe('messageForLocale', () => {
  it('returns Spanish for es locales', () => {
    expect(messageForLocale(row({ id: '1', severity: 'info' }), 'es')).toBe('ES');
  });

  it('returns English otherwise', () => {
    expect(messageForLocale(row({ id: '1', severity: 'info' }), 'en')).toBe('EN');
  });
});
