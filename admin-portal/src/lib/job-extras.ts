/**
 * KAN-157: job-level extra customer price and extra technician pay.
 *
 * Thin wrapper over the KAN-156 amount rules (`parseAmount` in property-pricing.ts): a number >= 0
 * with at most two decimals, or null (unset). These are the quoted extra / ad-hoc amounts on one
 * job, independent of has_paid_extras / send_paid_extra_report (ADR-002) and of the property's
 * regular-service rates (ADR-003). Office roles only; a technician sending either field gets 403.
 *
 * No server-only imports so the admin forms can reuse the constants.
 */
import { isOfficeRole } from '@/lib/entitlements';
import { parseAmount, type PriceAmount } from '@/lib/property-pricing';

export const JOB_EXTRA_FIELDS = ['extra_customer_price', 'extra_technician_pay'] as const;
export type JobExtraField = (typeof JOB_EXTRA_FIELDS)[number];

/** Column list for PostgREST selects (office callers only). */
export const JOB_EXTRA_SELECT: string = 'extra_customer_price, extra_technician_pay';

export type JobExtras = Record<JobExtraField, PriceAmount>;

export type JobExtrasInput =
  | { ok: true; provided: Partial<JobExtras> }
  | { ok: false; status: 400 | 403; error: string };

/**
 * Reads both fields from a request body. Absent => untouched. Present => the caller must be an
 * office role (403 otherwise, nothing written) and each value must be a valid amount (400
 * otherwise). The 403 check runs first so a technician never learns validation details.
 */
export function parseJobExtrasInput(body: unknown, role: string | null | undefined): JobExtrasInput {
  const source = (body ?? {}) as Record<string, unknown>;
  const present = JOB_EXTRA_FIELDS.filter((field) => source[field] !== undefined);
  if (present.length === 0) return { ok: true, provided: {} };
  if (!isOfficeRole(role)) {
    return { ok: false, status: 403, error: 'Only office roles can set extra customer price or technician pay' };
  }
  const provided: Partial<JobExtras> = {};
  for (const field of present) {
    const parsed = parseAmount(source[field], field);
    if (!parsed.ok) return { ok: false, status: 400, error: parsed.error };
    provided[field] = parsed.value;
  }
  return { ok: true, provided };
}

/** True when the body mentions either field (even as null). */
export function bodyHasJobExtras(body: unknown): boolean {
  const source = (body ?? {}) as Record<string, unknown>;
  return JOB_EXTRA_FIELDS.some((field) => source[field] !== undefined);
}

/** Removes both extra fields (used for every non-office payload). */
export function stripJobExtras<T extends Record<string, unknown>>(row: T): Omit<T, JobExtraField> {
  const copy: Record<string, unknown> = { ...row };
  for (const field of JOB_EXTRA_FIELDS) delete copy[field];
  return copy as Omit<T, JobExtraField>;
}

export function sanitizeJobForRole<T extends Record<string, unknown>>(
  row: T,
  role: string | null | undefined,
): T | Omit<T, JobExtraField> {
  return isOfficeRole(role) ? row : stripJobExtras(row);
}
