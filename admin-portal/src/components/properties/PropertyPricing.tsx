'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatUsd, type PriceAmount } from '@/lib/property-pricing';

type HistoryRow = {
  id: string;
  field: 'customer_price' | 'technician_pay';
  old_value: PriceAmount;
  new_value: PriceAmount;
  source: 'manual' | 'bulk' | 'import';
  batch_id: string | null;
  changed_by_name: string | null;
  created_at: string;
};

/**
 * KAN-156: current customer price / technician pay and the change history (newest first) for one
 * property. Render only for office roles; the API refuses everyone else anyway.
 */
export function PropertyPricing({
  propertyId,
  customerPrice,
  technicianPay,
}: {
  propertyId: string;
  customerPrice: unknown;
  technicianPay: unknown;
}) {
  const t = useTranslations();
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/properties/${propertyId}/price-history`);
        const body = (await res.json().catch(() => ({}))) as { data?: HistoryRow[]; error?: string; code?: string };
        if (!res.ok) {
          if (!cancelled) setError(body.code === 'SCHEMA_PENDING' ? t('pricing_schemaPending') : body.error || res.statusText);
          return;
        }
        if (!cancelled) setRows(body.data ?? []);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [propertyId, t]);

  const notSet = t('pricing_notSet');

  return (
    <div className="space-y-4" data-testid="property-pricing">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t('pricing_section')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <p>
            <span className="text-muted-foreground">{t('pricing_customerPrice')}:</span>{' '}
            <span data-testid="pricing-customer-price">{formatUsd(customerPrice, notSet)}</span>
          </p>
          <p>
            <span className="text-muted-foreground">{t('pricing_technicianPay')}:</span>{' '}
            <span data-testid="pricing-technician-pay">{formatUsd(technicianPay, notSet)}</span>
          </p>
        </CardContent>
      </Card>

      <Card data-testid="price-history">
        <CardHeader>
          <CardTitle className="text-base">{t('pricing_historyTitle')}</CardTitle>
        </CardHeader>
        <CardContent>
          {error && <p className="text-sm text-destructive">{error}</p>}
          {!loading && !error && rows.length === 0 && (
            <p className="text-sm text-muted-foreground" data-testid="price-history-empty">
              {t('pricing_historyEmpty')}
            </p>
          )}
          {rows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-muted-foreground">
                    <th className="py-2 pr-4 font-medium">{t('pricing_col_date')}</th>
                    <th className="py-2 pr-4 font-medium">{t('pricing_col_field')}</th>
                    <th className="py-2 pr-4 font-medium">{t('pricing_col_change')}</th>
                    <th className="py-2 pr-4 font-medium">{t('pricing_col_source')}</th>
                    <th className="py-2 pr-4 font-medium">{t('pricing_col_by')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className="border-b last:border-0" data-testid="price-history-row">
                      <td className="py-2 pr-4 whitespace-nowrap">{new Date(row.created_at).toLocaleString()}</td>
                      <td className="py-2 pr-4">
                        {t(row.field === 'customer_price' ? 'pricing_customerPrice' : 'pricing_technicianPay')}
                      </td>
                      <td className="py-2 pr-4 whitespace-nowrap">
                        {formatUsd(row.old_value, notSet)} → {formatUsd(row.new_value, notSet)}
                      </td>
                      <td className="py-2 pr-4">
                        {t(
                          row.source === 'bulk'
                            ? 'pricing_source_bulk'
                            : row.source === 'import'
                              ? 'pricing_source_import'
                              : 'pricing_source_manual',
                        )}
                        {(row.source === 'bulk' || row.source === 'import') && row.batch_id && (
                          <span className="block font-mono text-xs text-muted-foreground" title={row.batch_id}>
                            {t('pricing_batch')}: {row.batch_id}
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-4">{row.changed_by_name ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
