'use client';

/**
 * KAN-158: client hooks for the /payroll preview and downloads.
 */
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-fetch';
import { queryKeys } from '@/lib/query-keys';
import type { PayrollRow, PayrollTechSummary, PayrollTechnicianTotal, PayrollTotals } from '@/lib/payroll-export';

export type PayrollFilters = {
  dateFrom: string;
  dateTo: string;
  technicianId?: string | null;
  routeId?: string | null;
};

export type PayrollPreview = {
  dateFrom: string;
  dateTo: string;
  filters: { technicianId: string | null; routeId: string | null };
  rows: PayrollRow[];
  summary: PayrollTechSummary[];
  technicianTotals: PayrollTechnicianTotal[];
  totals: PayrollTotals;
  completed: number;
  rowCount: number;
  warnings: string[];
};

export class PayrollApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'PayrollApiError';
  }
}

function buildParams(filters: PayrollFilters, format: 'json' | 'csv' | 'xlsx', extra?: Record<string, string>) {
  const params = new URLSearchParams({
    date_from: filters.dateFrom,
    date_to: filters.dateTo,
    format,
    summary: '1',
    ...extra,
  });
  if (filters.technicianId) params.set('technician_id', filters.technicianId);
  if (filters.routeId) params.set('route_id', filters.routeId);
  return params;
}

async function fetchPayrollPreview(filters: PayrollFilters): Promise<PayrollPreview> {
  const params = buildParams(filters, 'json');
  const res = await apiFetch(`/api/reports/jobs/payroll?${params.toString()}`, { timeoutMs: 60_000 });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new PayrollApiError(
      (data as { error?: string; message?: string }).message ||
        (data as { error?: string }).error ||
        res.statusText,
      res.status,
      (data as { error?: string }).error,
    );
  }
  return data as PayrollPreview;
}

export function usePayrollPreview(filters: PayrollFilters | null, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: filters
      ? queryKeys.payroll.preview({
          date_from: filters.dateFrom,
          date_to: filters.dateTo,
          technician_id: filters.technicianId ?? undefined,
          route_id: filters.routeId ?? undefined,
        })
      : queryKeys.payroll.preview({}),
    queryFn: () => fetchPayrollPreview(filters!),
    staleTime: 30 * 1000,
    enabled: (options?.enabled ?? true) && Boolean(filters?.dateFrom && filters?.dateTo),
    retry: false,
  });
}

function filenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const m = /filename="([^"]+)"/i.exec(header);
  return m?.[1] ?? fallback;
}

export async function downloadPayroll(
  filters: PayrollFilters,
  format: 'csv' | 'xlsx',
  locale?: string,
): Promise<void> {
  const params = buildParams(filters, format, locale ? { locale } : undefined);
  const res = await apiFetch(`/api/reports/jobs/payroll?${params.toString()}`, { timeoutMs: 120_000 });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new PayrollApiError(
      (data as { message?: string; error?: string }).message ||
        (data as { error?: string }).error ||
        res.statusText,
      res.status,
      (data as { error?: string }).error,
    );
  }
  const blob = await res.blob();
  const fallback = `payroll_${filters.dateFrom}_${filters.dateTo}.${format}`;
  const name = filenameFromDisposition(res.headers.get('Content-Disposition'), fallback);
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}
