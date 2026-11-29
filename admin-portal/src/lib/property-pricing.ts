/**
 * KAN-156: per-property customer price and technician pay — pure parse / validate / diff helpers.
 *
 * Amounts are USD-style numbers with at most two decimals, stored as NUMERIC(10,2) (nullable;
 * null = "not set"). All arithmetic and comparisons go through integer cents so float noise
 * (0.1 + 0.2) never leaks into a stored value or a history row. Office roles only; the same
 * company-scoped RLS as the rest of cadenza_properties still applies on top.
 *
 * No server-only imports here: the property form and the bulk page reuse `formatUsd`.
 */
import { isOfficeRole } from '@/lib/entitlements';

export const PRICE_FIELDS = ['customer_price', 'technician_pay'] as const;
export type PriceField = (typeof PRICE_FIELDS)[number];

/** Column list for PostgREST selects. */
export const PRICE_SELECT: string = 'customer_price, technician_pay';

export type PriceAmount = number | null;

/** NUMERIC(10,2) upper bound. */
export const MAX_AMOUNT_CENTS = 9_999_999_999;

export type PropertyAmounts = Record<PriceField, PriceAmount>;

export function isPriceField(value: unknown): value is PriceField {
  return typeof value === 'string' && (PRICE_FIELDS as readonly string[]).includes(value);
}

/** Converts a number with at most two decimals to integer cents; null when it has more. */
export function toCents(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const scaled = value * 100;
  const cents = Math.round(scaled);
  if (Math.abs(scaled - cents) > 1e-6) return null;
  return cents;
}

export function fromCents(cents: number): number {
  return cents / 100;
}

export type AmountParse = { ok: true; value: PriceAmount } | { ok: false; error: string };

/** Validates one amount: a finite number >= 0 with at most 2 decimals, or null (unset). */
export function parseAmount(raw: unknown, label = 'amount'): AmountParse {
  if (raw === null) return { ok: true, value: null };
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return { ok: false, error: `${label} must be a number or null` };
  }
  if (raw < 0) return { ok: false, error: `${label} must be 0 or greater` };
  const cents = toCents(raw);
  if (cents === null) return { ok: false, error: `${label} must have at most 2 decimal places` };
  if (cents > MAX_AMOUNT_CENTS) return { ok: false, error: `${label} is too large` };
  return { ok: true, value: fromCents(cents) };
}

/** Numeric equality for two nullable amounts (null equals only null). */
export function amountsEqual(a: unknown, b: unknown): boolean {
  const left = normalizeStored(a);
  const right = normalizeStored(b);
  if (left === null || right === null) return left === right;
  return toCents(left) === toCents(right);
}

/** Normalizes a stored value (PostgREST may return number or numeric string) to number | null. */
export function normalizeStored(raw: unknown): PriceAmount {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(n) ? n : null;
}

export type PricingInput =
  | { ok: true; provided: Partial<PropertyAmounts> }
  | { ok: false; status: 400 | 403; error: string };

/**
 * Reads `customer_price` / `technician_pay` from a request body. Absent => untouched. Present =>
 * the caller must be an office role (403 otherwise, nothing is written) and each value must be a
 * valid amount (400 otherwise). The 403 check runs first so a technician never learns validation
 * details and never has an amount written.
 */
export function parsePricingInput(body: unknown, role: string | null | undefined): PricingInput {
  const source = (body ?? {}) as Record<string, unknown>;
  const present = PRICE_FIELDS.filter((field) => source[field] !== undefined);
  if (present.length === 0) return { ok: true, provided: {} };
  if (!isOfficeRole(role)) {
    return { ok: false, status: 403, error: 'Only office roles can set customer price or technician pay' };
  }
  const provided: Partial<PropertyAmounts> = {};
  for (const field of present) {
    const parsed = parseAmount(source[field], field);
    if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
    provided[field] = parsed.value;
  }
  return { ok: true, provided };
}

export type PriceChange = { field: PriceField; old_value: PriceAmount; new_value: PriceAmount };

/** Fields in `next` whose value differs from `current` (numeric equality). No change => no rows. */
export function diffPriceChanges(
  current: Record<string, unknown>,
  next: Partial<PropertyAmounts>,
): PriceChange[] {
  const changes: PriceChange[] = [];
  for (const field of PRICE_FIELDS) {
    if (next[field] === undefined) continue;
    const oldValue = normalizeStored(current[field]);
    const newValue = next[field] as PriceAmount;
    if (!amountsEqual(oldValue, newValue)) {
      changes.push({ field, old_value: oldValue, new_value: newValue });
    }
  }
  return changes;
}

/** Removes both amount fields (used for every non-office payload). */
export function stripPricing<T extends Record<string, unknown>>(row: T): Omit<T, PriceField> {
  const copy: Record<string, unknown> = { ...row };
  for (const field of PRICE_FIELDS) delete copy[field];
  return copy as Omit<T, PriceField>;
}

export function sanitizeForRole<T extends Record<string, unknown>>(
  row: T,
  role: string | null | undefined,
): T | Omit<T, PriceField> {
  return isOfficeRole(role) ? row : stripPricing(row);
}

// ---------------------------------------------------------------------------------------------
// Bulk edit
// ---------------------------------------------------------------------------------------------

export const BULK_MODES = ['add', 'set'] as const;
export type BulkMode = (typeof BULK_MODES)[number];

export type BulkFilter = {
  field: PriceField;
  /** Current amount to match; null matches only properties whose amount is unset (never 0). */
  match_value: PriceAmount;
  mode: BulkMode;
  /** add: signed delta (may be negative, never 0). set: absolute new amount (>= 0). */
  amount: number;
  include_inactive: boolean;
};

export type BulkParse =
  | { ok: true; filter: BulkFilter; preview_token: string | null }
  | { ok: false; status: 400; error: string };

const bad = (error: string): BulkParse => ({ ok: false, status: 400, error });

/** Validates the preview / apply request body. `preview_token` is read but not required here. */
export function parseBulkRequest(body: unknown): BulkParse {
  const source = (body ?? {}) as Record<string, unknown>;

  if (!isPriceField(source.field)) return bad('field must be customer_price or technician_pay');
  if (source.match_value === undefined) return bad('match_value is required (a number, or null for unset)');
  const match = parseAmount(source.match_value, 'match_value');
  if (!match.ok) return bad(match.error);

  if (source.mode !== 'add' && source.mode !== 'set') return bad('mode must be add or set');
  if (typeof source.amount !== 'number' || !Number.isFinite(source.amount)) {
    return bad('amount must be a number');
  }
  const amountCents = toCents(source.amount);
  if (amountCents === null) return bad('amount must have at most 2 decimal places');
  if (Math.abs(amountCents) > MAX_AMOUNT_CENTS) return bad('amount is too large');

  if (source.mode === 'set') {
    if (amountCents < 0) return bad('amount must be 0 or greater when mode is set');
    if (match.value !== null && toCents(match.value) === amountCents) {
      return bad('amount equals the matched value: nothing would change');
    }
  } else {
    if (amountCents === 0) return bad('amount must not be 0 when mode is add');
    if (match.value === null) {
      return bad('mode add needs a matched amount; use mode set to fill unset amounts');
    }
  }

  if (source.include_inactive !== undefined && typeof source.include_inactive !== 'boolean') {
    return bad('include_inactive must be a boolean');
  }
  const token = source.preview_token;
  if (token !== undefined && typeof token !== 'string') return bad('preview_token must be a string');

  return {
    ok: true,
    filter: {
      field: source.field,
      match_value: match.value,
      mode: source.mode,
      amount: fromCents(amountCents),
      include_inactive: source.include_inactive === true,
    },
    preview_token: typeof token === 'string' ? token : null,
  };
}

/** Next amount for one property, or null when it cannot be computed (adding to an unset amount). */
export function computeNextAmount(mode: BulkMode, current: PriceAmount, amount: number): PriceAmount {
  const amountCents = toCents(amount);
  if (amountCents === null) return null;
  if (mode === 'set') return fromCents(amountCents);
  const currentCents = current === null ? null : toCents(current);
  if (currentCents === null) return null;
  return fromCents(currentCents + amountCents);
}

export function isNegative(value: PriceAmount): boolean {
  return value !== null && value < 0;
}

/** USD-style display: 120 => "$120.00". Null / undefined => the placeholder. */
export function formatUsd(value: unknown, placeholder = '—'): string {
  const n = normalizeStored(value);
  if (n === null) return placeholder;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

/** Parses an <input> string into a request value: '' => null (clear), else a number or NaN. */
export function parseAmountInput(raw: string): PriceAmount {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  return Number(trimmed);
}
