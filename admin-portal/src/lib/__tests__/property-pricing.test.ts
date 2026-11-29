/**
 * @jest-environment node
 */
import {
  amountsEqual,
  computeNextAmount,
  diffPriceChanges,
  formatUsd,
  parseAmount,
  parseBulkRequest,
  parsePricingInput,
  stripPricing,
  toCents,
} from '../property-pricing';
import { computePreviewToken } from '../property-pricing-server';

describe('parseAmount (KAN-156)', () => {
  it.each([0, 0.5, 120, 120.5, 99999999.99])('accepts %p', (value) => {
    expect(parseAmount(value)).toEqual({ ok: true, value });
  });

  it('accepts null (unset)', () => {
    expect(parseAmount(null)).toEqual({ ok: true, value: null });
  });

  it.each([-1, -0.01, 120.001, 1.005, NaN, Infinity, '12', true, {}, 100000000])('rejects %p', (value) => {
    expect(parseAmount(value).ok).toBe(false);
  });

  it('is not fooled by float noise (0.1 + 0.2)', () => {
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(parseAmount(0.1 + 0.2)).toEqual({ ok: true, value: 0.3 });
  });
});

describe('amountsEqual / diffPriceChanges', () => {
  it('treats null as equal only to null; 0 is a real amount', () => {
    expect(amountsEqual(null, null)).toBe(true);
    expect(amountsEqual(null, 0)).toBe(false);
    expect(amountsEqual('120.00', 120)).toBe(true);
    expect(amountsEqual(120.5, 120.51)).toBe(false);
  });

  it('returns only real changes, including clearing and setting from null', () => {
    const current = { customer_price: '120.00', technician_pay: null };
    expect(diffPriceChanges(current, { customer_price: 120, technician_pay: null })).toEqual([]);
    expect(diffPriceChanges(current, { customer_price: null })).toEqual([
      { field: 'customer_price', old_value: 120, new_value: null },
    ]);
    expect(diffPriceChanges(current, { technician_pay: 80 })).toEqual([
      { field: 'technician_pay', old_value: null, new_value: 80 },
    ]);
  });
});

describe('parsePricingInput', () => {
  it('absent fields are untouched for everyone', () => {
    expect(parsePricingInput({ customer_name: 'x' }, 'technician')).toEqual({ ok: true, provided: {} });
  });

  it.each(['owner', 'admin', 'operations'])('%s may set amounts', (role) => {
    expect(parsePricingInput({ customer_price: 10, technician_pay: null }, role)).toEqual({
      ok: true,
      provided: { customer_price: 10, technician_pay: null },
    });
  });

  it.each(['technician', null, undefined, 'bogus'])('%p gets 403, even for null', (role) => {
    const result = parsePricingInput({ technician_pay: null }, role);
    expect(result).toMatchObject({ ok: false, status: 403 });
  });

  it('403 wins over validation for non-office callers; 400 for office', () => {
    expect(parsePricingInput({ customer_price: -5 }, 'technician')).toMatchObject({ status: 403 });
    expect(parsePricingInput({ customer_price: -5 }, 'admin')).toMatchObject({ status: 400 });
    expect(parsePricingInput({ customer_price: 1.234 }, 'admin')).toMatchObject({ status: 400 });
    expect(parsePricingInput({ customer_price: '12' }, 'admin')).toMatchObject({ status: 400 });
  });
});

describe('stripPricing / formatUsd', () => {
  it('removes both amounts and keeps the rest', () => {
    expect(stripPricing({ id: 'p', customer_price: 1, technician_pay: 2, address: 'a' })).toEqual({
      id: 'p',
      address: 'a',
    });
  });

  it('formats USD with two decimals and a placeholder for unset', () => {
    expect(formatUsd(120)).toBe('$120.00');
    expect(formatUsd('0.5')).toBe('$0.50');
    expect(formatUsd(1234.5)).toBe('$1,234.50');
    expect(formatUsd(null, 'Not set')).toBe('Not set');
    expect(formatUsd(undefined)).toBe('—');
  });
});

describe('parseBulkRequest', () => {
  const ok = { field: 'customer_price', match_value: 120, mode: 'add', amount: 0.5 };

  it('parses the "add $0.50 to every property at $120" example', () => {
    expect(parseBulkRequest(ok)).toEqual({
      ok: true,
      filter: { field: 'customer_price', match_value: 120, mode: 'add', amount: 0.5, include_inactive: false },
      preview_token: null,
    });
  });

  it('match_value null means unset (set mode only)', () => {
    expect(parseBulkRequest({ ...ok, match_value: null, mode: 'set', amount: 100 })).toMatchObject({
      ok: true,
      filter: { match_value: null },
    });
    expect(parseBulkRequest({ ...ok, match_value: null })).toMatchObject({ ok: false, status: 400 });
  });

  it.each([
    ['unknown field', { ...ok, field: 'price' }],
    ['missing match_value', { field: 'customer_price', mode: 'add', amount: 1 }],
    ['negative match', { ...ok, match_value: -1 }],
    ['bad mode', { ...ok, mode: 'multiply' }],
    ['string amount', { ...ok, amount: '1' }],
    ['3-decimal amount', { ...ok, amount: 0.505 }],
    ['zero delta', { ...ok, amount: 0 }],
    ['negative absolute amount', { ...ok, mode: 'set', amount: -1 }],
    ['set equal to match', { ...ok, mode: 'set', amount: 120 }],
    ['non-boolean include_inactive', { ...ok, include_inactive: 'yes' }],
  ])('400 for %s', (_label, body) => {
    expect(parseBulkRequest(body)).toMatchObject({ ok: false, status: 400 });
  });

  it('allows a negative delta (subtract)', () => {
    expect(parseBulkRequest({ ...ok, amount: -0.5 })).toMatchObject({ ok: true, filter: { amount: -0.5 } });
  });
});

describe('computeNextAmount', () => {
  it('adds in cents without float noise', () => {
    expect(computeNextAmount('add', 0.1, 0.2)).toBe(0.3);
    expect(computeNextAmount('add', 120, 0.5)).toBe(120.5);
    expect(computeNextAmount('add', 1, -2)).toBe(-1);
  });
  it('set ignores the current value; add to unset has no result', () => {
    expect(computeNextAmount('set', null, 99)).toBe(99);
    expect(computeNextAmount('add', null, 1)).toBeNull();
  });
});

describe('computePreviewToken', () => {
  const a = { id: 'aaa', current: 120 as number | null };
  const b = { id: 'bbb', current: null as number | null };

  it('is order independent and stable', () => {
    expect(computePreviewToken([a, b])).toBe(computePreviewToken([b, a]));
    expect(computePreviewToken([a, b])).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes when the set or any current value changes', () => {
    const base = computePreviewToken([a, b]);
    expect(computePreviewToken([a])).not.toBe(base);
    expect(computePreviewToken([{ ...a, current: 120.5 }, b])).not.toBe(base);
    expect(computePreviewToken([a, { ...b, current: 0 }])).not.toBe(base);
  });

  it('treats 120 and 120.00 as the same value', () => {
    expect(computePreviewToken([{ id: 'x', current: 120 }])).toBe(computePreviewToken([{ id: 'x', current: 120.0 }]));
  });
});
