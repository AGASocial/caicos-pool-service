/**
 * KAN-289 — default visit reasons ensure (AC-1/AC-2 style without DB migration).
 */
import {
  DEFAULT_VISIT_REASONS,
  defaultVisitReasonSlugs,
  ensureDefaultVisitReasons,
  type VisitReasonsDb,
} from '../default-visit-reasons';

function makeClient(opts: {
  active: Array<{ id: string; slug: string; label: string; sort_order: number }>;
  insertError?: { message: string; code?: string } | null;
}): { client: VisitReasonsDb; inserts: unknown[] } {
  const inserts: unknown[] = [];
  let active = [...opts.active];

  const client: VisitReasonsDb = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: async () => ({ data: active, error: null }),
        }),
      }),
      insert: async (rows) => {
        inserts.push(rows);
        if (opts.insertError) return { error: opts.insertError };
        active = rows.map((r, i) => ({
          id: `id-${i}`,
          slug: r.slug,
          label: r.label,
          sort_order: r.sort_order,
        }));
        return { error: null };
      },
    }),
  };

  return { client, inserts };
}

describe('DEFAULT_VISIT_REASONS', () => {
  it('has the seven canonical slugs', () => {
    expect(defaultVisitReasonSlugs()).toEqual([
      'routine',
      'repair',
      'warranty',
      'opening',
      'quote',
      'callback',
      'other',
    ]);
    expect(DEFAULT_VISIT_REASONS).toHaveLength(7);
  });
});

describe('ensureDefaultVisitReasons', () => {
  it('returns existing rows without inserting (AC-2: non-empty untouched)', async () => {
    const existing = [
      { id: '1', slug: 'custom', label: 'Custom', sort_order: 0 },
    ];
    const { client, inserts } = makeClient({ active: existing });
    const result = await ensureDefaultVisitReasons(client, 'co-1');
    expect(result.seeded).toBe(false);
    expect(result.reasons).toEqual(existing);
    expect(inserts).toHaveLength(0);
  });

  it('inserts seven defaults when catalog is empty (AC-1)', async () => {
    const { client, inserts } = makeClient({ active: [] });
    const result = await ensureDefaultVisitReasons(client, 'co-1');
    expect(result.seeded).toBe(true);
    expect(result.reasons).toHaveLength(7);
    expect(result.reasons.map((r) => r.slug)).toEqual(defaultVisitReasonSlugs());
    expect(inserts).toHaveLength(1);
    const rows = inserts[0] as Array<{ company_id: string; slug: string }>;
    expect(rows.every((r) => r.company_id === 'co-1')).toBe(true);
  });

  it('surfaces insert failure when still empty (e.g. RLS)', async () => {
    const { client } = makeClient({
      active: [],
      insertError: { message: 'new row violates row-level security', code: '42501' },
    });
    const result = await ensureDefaultVisitReasons(client, 'co-1');
    expect(result.seeded).toBe(false);
    expect(result.reasons).toHaveLength(0);
    expect(result.error).toMatch(/row-level security/i);
  });
});
