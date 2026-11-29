import {
  bodyHasJobExtras,
  parseJobExtrasInput,
  sanitizeJobForRole,
  stripJobExtras,
} from '../job-extras';
import { jobExtrasToTexts, parseJobExtraTexts } from '@/components/jobs/JobExtraAmounts';

describe('job-extras (KAN-157)', () => {
  it('absent fields are untouched for any role', () => {
    expect(parseJobExtrasInput({ notes: 'x' }, 'technician')).toEqual({ ok: true, provided: {} });
    expect(bodyHasJobExtras({ notes: 'x' })).toBe(false);
  });

  it('office roles get validated amounts; null clears; 2-decimal normalization', () => {
    for (const role of ['owner', 'admin', 'operations']) {
      expect(parseJobExtrasInput({ extra_customer_price: 20.5, extra_technician_pay: null }, role)).toEqual({
        ok: true,
        provided: { extra_customer_price: 20.5, extra_technician_pay: null },
      });
    }
    expect(bodyHasJobExtras({ extra_technician_pay: null })).toBe(true);
  });

  it('403 before 400 for non-office roles, including no role at all', () => {
    for (const role of ['technician', null, undefined, 'bogus']) {
      expect(parseJobExtrasInput({ extra_customer_price: -1 }, role)).toMatchObject({ ok: false, status: 403 });
    }
  });

  it('400 for negative, non-numeric, and over-precise values', () => {
    for (const bad of [-1, 'x', '5', 1.001, true, {}, NaN]) {
      expect(parseJobExtrasInput({ extra_customer_price: bad }, 'admin')).toMatchObject({ ok: false, status: 400 });
    }
  });

  it('strips amounts for non-office roles only', () => {
    const job = { id: 'j', extra_customer_price: 1, extra_technician_pay: 2 };
    expect(stripJobExtras(job)).toEqual({ id: 'j' });
    expect(sanitizeJobForRole(job, 'technician')).toEqual({ id: 'j' });
    expect(sanitizeJobForRole(job, undefined)).toEqual({ id: 'j' });
    expect(sanitizeJobForRole(job, 'operations')).toBe(job);
  });
});

describe('job extra form texts (KAN-157)', () => {
  it('formats stored values for inputs and leaves unset empty', () => {
    expect(jobExtrasToTexts({ extra_customer_price: 20, extra_technician_pay: '12.5' })).toEqual({
      extra_customer_price: '20.00',
      extra_technician_pay: '12.50',
    });
    expect(jobExtrasToTexts({ extra_customer_price: null })).toEqual({
      extra_customer_price: '',
      extra_technician_pay: '',
    });
    expect(jobExtrasToTexts(undefined)).toEqual({ extra_customer_price: '', extra_technician_pay: '' });
  });

  it('create: only non-empty fields are sent', () => {
    expect(parseJobExtraTexts({ extra_customer_price: '', extra_technician_pay: '' })).toEqual({ ok: true, values: {} });
    expect(parseJobExtraTexts({ extra_customer_price: '20', extra_technician_pay: '' })).toEqual({
      ok: true,
      values: { extra_customer_price: 20 },
    });
    expect(parseJobExtraTexts({ extra_customer_price: '-1', extra_technician_pay: '' })).toEqual({
      ok: false,
      field: 'extra_customer_price',
    });
  });

  it('edit: only changed fields are sent; clearing sends null', () => {
    const initial = { extra_customer_price: '20.00', extra_technician_pay: '12.50' };
    expect(parseJobExtraTexts(initial, initial)).toEqual({ ok: true, values: {} });
    expect(parseJobExtraTexts({ extra_customer_price: '', extra_technician_pay: '12.50' }, initial)).toEqual({
      ok: true,
      values: { extra_customer_price: null },
    });
    expect(parseJobExtraTexts({ extra_customer_price: '20.00', extra_technician_pay: '1.234' }, initial)).toEqual({
      ok: false,
      field: 'extra_technician_pay',
    });
  });
});
