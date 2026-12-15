/**
 * KAN-289 — default visit reason catalog (code-only ensure).
 * Labels/slugs match original migration 20260328140000 (English).
 */

export const DEFAULT_VISIT_REASONS = [
  { slug: 'routine', label: 'Routine service', sort_order: 0 },
  { slug: 'repair', label: 'Repair', sort_order: 10 },
  { slug: 'warranty', label: 'Warranty', sort_order: 20 },
  { slug: 'opening', label: 'Opening', sort_order: 30 },
  { slug: 'quote', label: 'Quote / estimate', sort_order: 40 },
  { slug: 'callback', label: 'Callback', sort_order: 50 },
  { slug: 'other', label: 'Other', sort_order: 100 },
] as const;

export type VisitReasonRow = {
  id: string;
  slug: string;
  label: string;
  sort_order: number;
};

type ListResult = { data: VisitReasonRow[] | null; error: { message: string } | null };
type InsertResult = { error: { message: string; code?: string } | null };

/** Minimal shape used by ensure (Supabase query builder satisfies this). */
export type VisitReasonsDb = {
  from: (table: 'cadenza_visit_reasons') => {
    select: (cols: string) => {
      eq: (col: string, val: unknown) => {
        order: (col: string, opts: { ascending: boolean }) => PromiseLike<ListResult>;
      };
    };
    insert: (
      rows: Array<{
        company_id: string;
        slug: string;
        label: string;
        sort_order: number;
      }>,
    ) => PromiseLike<InsertResult>;
  };
};

/**
 * If the company has no active visit reasons, insert the seven defaults
 * (owner/admin RLS). Idempotent via unique (company_id, slug).
 */
export async function ensureDefaultVisitReasons(
  client: VisitReasonsDb,
  companyId: string,
): Promise<{ reasons: VisitReasonRow[]; seeded: boolean; error?: string }> {
  const { data: existing, error: listError } = await client
    .from('cadenza_visit_reasons')
    .select('id, slug, label, sort_order')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (listError) {
    return { reasons: [], seeded: false, error: listError.message };
  }

  if (existing && existing.length > 0) {
    return { reasons: existing, seeded: false };
  }

  const { error: insertError } = await client.from('cadenza_visit_reasons').insert(
    DEFAULT_VISIT_REASONS.map((r) => ({
      company_id: companyId,
      slug: r.slug,
      label: r.label,
      sort_order: r.sort_order,
    })),
  );

  if (insertError) {
    const { data: again } = await client
      .from('cadenza_visit_reasons')
      .select('id, slug, label, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true });
    if (again && again.length > 0) {
      return { reasons: again, seeded: false };
    }
    return { reasons: [], seeded: false, error: insertError.message };
  }

  const { data: seeded, error: afterError } = await client
    .from('cadenza_visit_reasons')
    .select('id, slug, label, sort_order')
    .eq('is_active', true)
    .order('sort_order', { ascending: true });

  if (afterError) {
    return { reasons: [], seeded: true, error: afterError.message };
  }

  return { reasons: seeded ?? [], seeded: true };
}

export function defaultVisitReasonSlugs(): string[] {
  return DEFAULT_VISIT_REASONS.map((r) => r.slug);
}
