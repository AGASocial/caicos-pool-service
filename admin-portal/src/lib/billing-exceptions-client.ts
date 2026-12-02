'use client';

/**
 * KAN-159: TanStack Query client hook for GET /api/reports/billing-exceptions.
 */
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-fetch';
import { queryKeys } from '@/lib/query-keys';
import type {
  BillingExceptionsResponse,
  BillingExceptionType,
} from '@/lib/billing-exceptions';

export type BillingExceptionsFilters = {
  dateFrom: string;
  dateTo: string;
  type?: BillingExceptionType | null;
};

export class BillingExceptionsApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'BillingExceptionsApiError';
  }
}

async function fetchBillingExceptions(
  filters: BillingExceptionsFilters,
): Promise<BillingExceptionsResponse> {
  const params = new URLSearchParams({
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
  });
  if (filters.type) params.set('type', filters.type);

  const res = await apiFetch(`/api/reports/billing-exceptions?${params.toString()}`, {
    timeoutMs: 60_000,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new BillingExceptionsApiError(
      (data as { error?: string; message?: string }).message ||
        (data as { error?: string }).error ||
        res.statusText,
      res.status,
    );
  }
  return data as BillingExceptionsResponse;
}

export function useBillingExceptions(
  filters: BillingExceptionsFilters | null,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: filters
      ? queryKeys.billingExceptions.list({
          date_from: filters.dateFrom,
          date_to: filters.dateTo,
          type: filters.type ?? undefined,
        })
      : queryKeys.billingExceptions.list({}),
    queryFn: () => fetchBillingExceptions(filters!),
    staleTime: 30 * 1000,
    enabled: (options?.enabled ?? true) && Boolean(filters?.dateFrom && filters?.dateTo),
    retry: false,
  });
}
