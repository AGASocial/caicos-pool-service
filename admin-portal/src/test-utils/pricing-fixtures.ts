/** Shared fixture for KAN-156 pricing tests (generic labels only, two companies). */
import type { FakeDb, Row } from './fake-supabase';
import { computePreviewToken } from '@/lib/property-pricing-server';
import { computeNextAmount, normalizeStored, type PriceField } from '@/lib/property-pricing';

export const PR = {
  companyA: '00000000-0000-4000-8000-0000000000a1',
  companyB: '00000000-0000-4000-8000-0000000000b1',
  ownerA: '00000000-0000-4000-8000-00000000a010',
  adminA: '00000000-0000-4000-8000-00000000a011',
  opsA: '00000000-0000-4000-8000-00000000a012',
  techA: '00000000-0000-4000-8000-00000000a013',
  officeB: '00000000-0000-4000-8000-00000000b010',
  /** customer_price 120, technician_pay 80 */
  p120a: '00000000-0000-4000-8000-0000000000c1',
  /** customer_price 120, technician_pay null */
  p120b: '00000000-0000-4000-8000-0000000000c2',
  /** customer_price 120, inactive */
  p120inactive: '00000000-0000-4000-8000-0000000000c3',
  /** both amounts unset */
  pUnset: '00000000-0000-4000-8000-0000000000c4',
  /** customer_price 100 */
  p100: '00000000-0000-4000-8000-0000000000c5',
  /** customer_price 0 (zero is a real amount, never "unset") */
  pZero: '00000000-0000-4000-8000-0000000000c6',
  /** another company, customer_price 120 */
  foreign120: '00000000-0000-4000-8000-0000000000c7',
  /** another company, no amounts */
  foreignUnset: '00000000-0000-4000-8000-0000000000c8',
} as const;

const prop = (id: string, company: string, name: string, extra: Row = {}): Row => ({
  id,
  company_id: company,
  customer_name: name,
  address: `${name} Address`,
  city: 'Austin',
  is_active: true,
  is_shared: false,
  customer_price: null,
  technician_pay: null,
  ...extra,
});

export function makePricingDb(): FakeDb {
  return {
    cadenza_profiles: [
      { id: PR.ownerA, company_id: PR.companyA, role: 'owner', full_name: 'Owner A' },
      { id: PR.adminA, company_id: PR.companyA, role: 'admin', full_name: 'Admin A' },
      { id: PR.opsA, company_id: PR.companyA, role: 'operations', full_name: 'Ops A' },
      { id: PR.techA, company_id: PR.companyA, role: 'technician', full_name: 'Tech A' },
      { id: PR.officeB, company_id: PR.companyB, role: 'owner', full_name: 'Office B' },
    ],
    cadenza_properties: [
      prop(PR.p120a, PR.companyA, 'QA Billing A', { customer_price: 120, technician_pay: 80 }),
      prop(PR.p120b, PR.companyA, 'QA Billing B', { customer_price: 120 }),
      prop(PR.p120inactive, PR.companyA, 'QA Billing C', { customer_price: 120, is_active: false }),
      prop(PR.pUnset, PR.companyA, 'QA Billing D'),
      prop(PR.p100, PR.companyA, 'QA Billing E', { customer_price: 100 }),
      prop(PR.pZero, PR.companyA, 'QA Billing F', { customer_price: 0 }),
      prop(PR.foreign120, PR.companyB, 'QA Billing Foreign', { customer_price: 120 }),
      prop(PR.foreignUnset, PR.companyB, 'QA Billing Foreign Unset'),
    ],
    cadenza_property_price_history: [],
  };
}

type RpcResult = { data: unknown; error: { code: string; message: string } | null };

/**
 * In-memory mirror of the SQL function apply_property_price_bulk (same checks, same order), so the
 * route tests exercise the whole apply path. The real function is covered by the E2E spec.
 */
export function makePriceBulkRpc(db: FakeDb, userId: string | null) {
  const calls: Array<Record<string, unknown>> = [];
  const fail = (message: string): RpcResult => ({ data: null, error: { code: 'P0001', message } });
  const rpc = async (name: string, args: Record<string, unknown>): Promise<RpcResult> => {
    if (name !== 'apply_property_price_bulk') return fail('unknown function');
    calls.push(args);
    if (!userId) return fail('PRICE_BULK_UNAUTHENTICATED');
    const profile = db.cadenza_profiles.find((p) => p.id === userId);
    if (!profile || !['owner', 'admin', 'operations'].includes(String(profile.role))) {
      return fail('PRICE_BULK_FORBIDDEN');
    }
    const field = args.p_field as PriceField;
    const matches = db.cadenza_properties
      .filter((p) => p.company_id === profile.company_id)
      .filter((p) => args.p_include_inactive === true || p.is_active === true)
      .filter((p) => {
        const cur = normalizeStored(p[field]);
        return args.p_match_value === null ? cur === null : cur === args.p_match_value;
      })
      .map((p) => ({ id: String(p.id), current: normalizeStored(p[field]) }));
    if (matches.length === 0 || computePreviewToken(matches) !== args.p_expected_token) {
      return fail('PRICE_BULK_STALE');
    }
    const next = matches.map((m) => ({
      ...m,
      next: computeNextAmount(args.p_mode as 'add' | 'set', m.current, Number(args.p_amount)),
    }));
    if (next.some((n) => n.next !== null && n.next < 0)) return fail('PRICE_BULK_NEGATIVE');

    const batch = `batch-${calls.length}`;
    let updated = 0;
    for (const n of next) {
      if (n.next === n.current) continue;
      const row = db.cadenza_properties.find((p) => p.id === n.id)!;
      row[field] = n.next;
      db.cadenza_property_price_history.push({
        id: `h-${db.cadenza_property_price_history.length + 1}`,
        company_id: profile.company_id,
        property_id: n.id,
        field,
        old_value: n.current,
        new_value: n.next,
        source: 'bulk',
        batch_id: batch,
        changed_by: userId,
        created_at: new Date().toISOString(),
      });
      updated += 1;
    }
    return { data: [{ out_batch_id: batch, out_updated_count: updated }], error: null };
  };
  return { rpc, calls };
}

export const amountOf = (db: FakeDb, id: string, field: PriceField) =>
  db.cadenza_properties.find((p) => p.id === id)?.[field];
