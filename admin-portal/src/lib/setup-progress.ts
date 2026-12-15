/**
 * KAN-281 — derive guided setup progress from existing tables (no migration).
 */

import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';

export type SetupStepId = 'company' | 'technicians' | 'customer' | 'route';

export type SetupProgress = {
  company: boolean;
  technicians: boolean;
  customer: boolean;
  route: boolean;
  /** All four derived steps done */
  complete: boolean;
  /** Count of completed steps 0–4 */
  completedCount: number;
  /**
   * Hoy card visibility (ADR-003): only when ops graph is empty
   * (zero technicians AND zero properties). Prevents nagging existing tenants.
   */
  showDashboardCard: boolean;
  firstIncomplete: SetupStepId | null;
};

const STEPS: SetupStepId[] = ['company', 'technicians', 'customer', 'route'];

export function buildSetupProgress(input: {
  companyPhone: string | null | undefined;
  technicianCount: number;
  propertyCount: number;
  routeWithStopCount: number;
}): SetupProgress {
  const company = !!(input.companyPhone && String(input.companyPhone).trim());
  const technicians = input.technicianCount >= 1;
  const customer = input.propertyCount >= 1;
  const route = input.routeWithStopCount >= 1;
  const flags = { company, technicians, customer, route };
  const completedCount = STEPS.filter((s) => flags[s]).length;
  const complete = completedCount === STEPS.length;
  const firstIncomplete = STEPS.find((s) => !flags[s]) ?? null;
  const showDashboardCard =
    !complete && input.technicianCount === 0 && input.propertyCount === 0;
  return {
    ...flags,
    complete,
    completedCount,
    showDashboardCard,
    firstIncomplete,
  };
}

export async function fetchSetupProgress(
  client: CadenzaSupabaseClient,
  companyId: string,
): Promise<SetupProgress> {
  const head = { count: 'exact' as const, head: true };

  const [companyRes, techRes, propRes, routesRes] = await Promise.all([
    client
      .from('cadenza_companies')
      .select('phone')
      .eq('id', companyId)
      .maybeSingle(),
    client
      .from('cadenza_profiles')
      .select('id', head)
      .eq('company_id', companyId)
      .eq('role', 'technician'),
    client
      .from('cadenza_properties')
      .select('id', head)
      .eq('company_id', companyId)
      .eq('is_deleted', false),
    client
      .from('cadenza_routes')
      .select('id, cadenza_route_stops(id)')
      .eq('company_id', companyId)
      .eq('is_deleted', false),
  ]);

  const routes = (routesRes.data ?? []) as Array<{
    id: string;
    cadenza_route_stops?: Array<{ id: string }> | null;
  }>;
  const routeWithStopCount = routes.filter(
    (r) => Array.isArray(r.cadenza_route_stops) && r.cadenza_route_stops.length > 0,
  ).length;

  return buildSetupProgress({
    companyPhone: (companyRes.data as { phone?: string | null } | null)?.phone,
    technicianCount: techRes.count ?? 0,
    propertyCount: propRes.count ?? 0,
    routeWithStopCount,
  });
}
