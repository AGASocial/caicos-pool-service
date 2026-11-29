/**
 * Vercel AI Gateway helper (KAN-202).
 *
 * Model traffic goes through the AI SDK's default global provider, which is the Vercel AI Gateway:
 * pass a plain `provider/model` string to `streamText` / `generateText` and the SDK authenticates
 * with OIDC (`VERCEL_OIDC_TOKEN` on Vercel, `vercel env pull --environment=development` locally).
 *
 * This module deliberately imports no provider package and reads no provider key (no Groq, no
 * `AI_GATEWAY_API_KEY`). It only resolves the model id and estimates cost.
 */

/** Gateway ids look like `provider/model` (for example `anthropic/claude-haiku-5.5`). */
const GATEWAY_MODEL_ID_RE = /^[a-z0-9][a-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._:-]*$/;

export function isGatewayModelId(value: unknown): value is string {
  return typeof value === 'string' && GATEWAY_MODEL_ID_RE.test(value.trim());
}

/**
 * Resolve the Gateway model id. A valid `preferred` override wins; anything that is not a
 * `provider/model` string is ignored so a bad env value can never route to a bare provider id.
 */
export function resolveGatewayModelId(preferred: string | null | undefined, fallback: string): string {
  const candidate = preferred?.trim();
  return candidate && isGatewayModelId(candidate) ? candidate : fallback;
}

export type GatewayPricing = {
  /** USD per 1M input tokens. */
  inputPer1M: number;
  /** USD per 1M output tokens. */
  outputPer1M: number;
};

/**
 * Small pricing table for cost estimates (list prices, conservative). Gateway's invoice is the
 * source of truth; estimates are rounded up so the cap errs on the side of stopping early.
 */
export const GATEWAY_PRICING: Record<string, GatewayPricing> = {
  'anthropic/claude-haiku-5.5': { inputPer1M: 1, outputPer1M: 5 },
  'anthropic/claude-sonnet-5.5': { inputPer1M: 3, outputPer1M: 15 },
  'anthropic/claude-opus-5.5': { inputPer1M: 15, outputPer1M: 75 },
};

/** Used for ids that are not in the table: priced like a mid-tier model so the cap stays safe. */
export const FALLBACK_GATEWAY_PRICING: GatewayPricing = { inputPer1M: 3, outputPer1M: 15 };

export function pricingForModel(modelId: string): GatewayPricing {
  return GATEWAY_PRICING[modelId] ?? FALLBACK_GATEWAY_PRICING;
}

export type TokenUsage = {
  inputTokens?: number | null;
  outputTokens?: number | null;
};

/** Estimated USD cost, rounded up to 6 decimals. Zero tokens cost exactly zero. */
export function estimateCostUsd(modelId: string, usage: TokenUsage): number {
  const input = Math.max(0, Number(usage.inputTokens ?? 0));
  const output = Math.max(0, Number(usage.outputTokens ?? 0));
  if (input === 0 && output === 0) return 0;
  const pricing = pricingForModel(modelId);
  const raw = (input * pricing.inputPer1M + output * pricing.outputPer1M) / 1_000_000;
  return Math.ceil(raw * 1_000_000) / 1_000_000;
}
