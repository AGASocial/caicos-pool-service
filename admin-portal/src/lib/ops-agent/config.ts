/**
 * KAN-202 ops-agent configuration: kill switch, model, cap override, fake provider.
 * Everything here is read from `process.env` at call time (never cached) so tests and the
 * flag can change without a restart.
 */
import { resolveGatewayModelId } from '@/lib/ai/gateway';
import { isOfficeRole } from '@/lib/entitlements';

export const DEFAULT_OPS_AGENT_MODEL = 'anthropic/claude-haiku-5.5';
export const DEFAULT_OPS_AGENT_MONTHLY_CAP_USD = 5;

/** Server-side English fallback; the Sheet shows the localized `opsAgent_capReached` copy. */
export const CAP_REACHED_MESSAGE =
  "The operations assistant has reached this company's monthly cost limit. It will be available again next month, or an owner can raise the cap.";

type Env = Record<string, string | undefined>;

/** Kill switch. On only for `1` / `true` / `yes` (case-insensitive); off by default. */
export function isOpsAgentEnabled(env: Env = process.env): boolean {
  const value = env.OPS_AGENT_ENABLED?.trim().toLowerCase();
  return value === '1' || value === 'true' || value === 'yes';
}

/** Roles that may use the assistant: owner, admin, operations. */
export function canUseOpsAgent(role: string | null | undefined): boolean {
  return isOfficeRole(role);
}

/** Gateway `provider/model` id. `OPS_AGENT_MODEL` overrides the default. */
export function getOpsAgentModelId(env: Env = process.env): string {
  return resolveGatewayModelId(env.OPS_AGENT_MODEL, DEFAULT_OPS_AGENT_MODEL);
}

/** Optional emergency override of the per-company cap (USD). Invalid values are ignored. */
export function getOpsAgentCapOverrideUsd(env: Env = process.env): number | null {
  const raw = env.OPS_AGENT_MONTHLY_CAP_USD?.trim();
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Local-only fake provider so E2E does not depend on live Gateway credits. It is never allowed
 * in production builds or on Vercel production/preview, whatever the env var says.
 */
export function isFakeProviderEnabled(env: Env = process.env): boolean {
  const value = env.OPS_AGENT_FAKE_PROVIDER?.trim().toLowerCase();
  if (value !== '1' && value !== 'true' && value !== 'yes') return false;
  if (env.NODE_ENV === 'production') return false;
  if (env.VERCEL_ENV === 'production' || env.VERCEL_ENV === 'preview') return false;
  return true;
}
