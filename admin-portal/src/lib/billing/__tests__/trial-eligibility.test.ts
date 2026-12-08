/**
 * @jest-environment node
 */
import { isTrialEligible } from '../trial';

function makeSupabase(opts: {
  companyId?: string | null;
  members?: { id: string }[];
  priorPaid?: boolean;
}) {
  const companyId = opts.companyId === undefined ? 'co-1' : opts.companyId;
  const members = opts.members ?? [{ id: 'owner-1' }];
  const priorPaid = opts.priorPaid ?? false;

  return {
    from: jest.fn((table: string) => {
      if (table === 'cadenza_profiles') {
        return {
          select: () => ({
            eq: (col: string) => {
              // resolveCompanyBillingUserId: eq id → maybeSingle company
              // then eq company_id → eq role → order → limit → maybeSingle
              if (col === 'id') {
                return {
                  maybeSingle: async () => ({
                    data: companyId ? { company_id: companyId } : { company_id: null },
                  }),
                  // unused for billing resolve when first call uses maybeSingle
                  eq: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({ data: { id: 'owner-1' } }),
                      }),
                    }),
                  }),
                };
              }
              if (col === 'company_id') {
                return {
                  eq: () => ({
                    order: () => ({
                      limit: () => ({
                        maybeSingle: async () => ({ data: { id: 'owner-1' } }),
                      }),
                    }),
                  }),
                  in: () =>
                    Promise.resolve({
                      data: members,
                    }),
                };
              }
              return {
                maybeSingle: async () => ({ data: null }),
                eq: () => ({
                  order: () => ({
                    limit: () => ({
                      maybeSingle: async () => ({ data: { id: 'owner-1' } }),
                    }),
                  }),
                }),
              };
            },
          }),
        };
      }
      if (table === 'cadenza_billing_subscriptions') {
        return {
          select: () => ({
            in: () => ({
              neq: () => ({
                limit: () => ({
                  maybeSingle: async () => ({
                    data: priorPaid ? { id: 'sub-prior' } : null,
                  }),
                }),
              }),
            }),
          }),
        };
      }
      return {
        select: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null }) }),
        }),
      };
    }),
  };
}

describe('isTrialEligible', () => {
  it('is eligible when company has no prior paid rows', async () => {
    const supabase = makeSupabase({ priorPaid: false });
    await expect(isTrialEligible(supabase as never, 'user-1')).resolves.toBe(true);
  });

  it('is not eligible when any owner/admin had a paid subscription', async () => {
    const supabase = makeSupabase({ priorPaid: true });
    await expect(isTrialEligible(supabase as never, 'user-1')).resolves.toBe(false);
  });
});
