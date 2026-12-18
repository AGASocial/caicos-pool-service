import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { errorResponse } from '@/lib/billing/server';
import { logError } from '@/lib/observability/log-error';

export async function GET() {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !supabaseServiceKey) {
      return errorResponse('Server configuration error', 500);
    }

    // Create Supabase client to fetch plans
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { data: plans, error } = await supabase
      .from('cadenza_billing_plans')
      .select('*')
      .order('amount_cents', { ascending: true });

    if (error) {
      throw new Error(`Failed to fetch plans: ${error.message}`);
    }

    // Transform to match expected format
    const transformedPlans = plans?.map((plan) => {
      const features = (plan.features ?? {}) as Record<string, unknown>;
      const trialDays =
        typeof features.trial_days === 'number' && features.trial_days > 0
          ? features.trial_days
          : 0;
      return {
        id: plan.id,
        name: plan.name,
        currency: plan.currency,
        amountCents: plan.amount_cents,
        interval: plan.interval,
        features: plan.features,
        providerPriceMap: plan.provider_price_map,
        active: plan.active,
        trialDays,
      };
    });

    return NextResponse.json(
      { plans: transformedPlans || [] },
      {
        status: 200,
        headers: { 'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400' },
      },
    );
  } catch (error) {
    logError('Error fetching plans:', error);
    return errorResponse(
      error instanceof Error ? error.message : 'Failed to fetch plans',
      500
    );
  }
}
