/**
 * Per-company monthly cost cap for the ops agent (KAN-202).
 *
 * Runs on the caller's user-scoped client (RLS), never the service role: office roles of the
 * company may read `cadenza_companies` and the ops-agent message log.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { isMissingColumnError } from '@/lib/customer-reports/delivery-log';
import {
  DEFAULT_OPS_AGENT_MONTHLY_CAP_USD,
  getOpsAgentCapOverrideUsd,
} from '@/lib/ops-agent/config';

/** Thrown when the KAN-202 migration has not been applied (controlled 503 SCHEMA_PENDING). */
export class OpsAgentSchemaPendingError extends Error {
  readonly code = 'SCHEMA_PENDING';
  constructor(message = 'Ops-agent schema is not available yet') {
    super(message);
    this.name = 'OpsAgentSchemaPendingError';
  }
}

type DbError = { code?: string; message?: string } | null | undefined;

export function isOpsAgentSchemaPending(error: DbError): boolean {
  return Boolean(error) && (isMissingColumnError(error) || error?.code === '42P01');
}

export type OpsAgentCapStatus = {
  companyId: string;
  monthToDateUsd: number;
  capUsd: number;
  overCap: boolean;
};

/** First instant of the UTC calendar month. */
export function monthStartUtc(now = new Date()): string {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
}

/** The cap is reached at exactly the limit (`>=`). */
export function isOverMonthlyCap(monthToDateUsd: number, capUsd: number): boolean {
  return monthToDateUsd >= capUsd;
}

const PAGE_SIZE = 1000;
const MAX_PAGES = 50;

export async function getOpsAgentCapStatus(
  client: SupabaseClient,
  companyId: string,
  now = new Date(),
): Promise<OpsAgentCapStatus> {
  const { data: company, error: companyErr } = await client
    .from('cadenza_companies')
    .select('ops_agent_monthly_cap_usd')
    .eq('id', companyId)
    .maybeSingle();

  if (companyErr) {
    if (isOpsAgentSchemaPending(companyErr)) throw new OpsAgentSchemaPendingError();
    throw new Error(`Failed to load ops-agent cap: ${companyErr.message}`);
  }

  const columnCap = Number(
    (company as { ops_agent_monthly_cap_usd?: number | string | null } | null)
      ?.ops_agent_monthly_cap_usd ?? DEFAULT_OPS_AGENT_MONTHLY_CAP_USD,
  );
  const capUsd = getOpsAgentCapOverrideUsd() ?? (Number.isFinite(columnCap) ? columnCap : DEFAULT_OPS_AGENT_MONTHLY_CAP_USD);

  const since = monthStartUtc(now);
  let monthToDateUsd = 0;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const from = page * PAGE_SIZE;
    const { data: rows, error } = await client
      .from('cadenza_ops_agent_messages')
      .select('cost_usd')
      .eq('company_id', companyId)
      .gte('created_at', since)
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error) {
      if (isOpsAgentSchemaPending(error)) throw new OpsAgentSchemaPendingError();
      throw new Error(`Failed to sum ops-agent costs: ${error.message}`);
    }
    const batch = (rows ?? []) as Array<{ cost_usd: number | string | null }>;
    monthToDateUsd += batch.reduce((sum, row) => sum + Number(row.cost_usd ?? 0), 0);
    if (batch.length < PAGE_SIZE) break;
  }

  return { companyId, monthToDateUsd, capUsd, overCap: isOverMonthlyCap(monthToDateUsd, capUsd) };
}
