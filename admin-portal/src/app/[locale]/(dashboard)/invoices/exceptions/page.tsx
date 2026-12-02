'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { EntitlementGate } from '@/components/EntitlementGate';
import { PageHeader } from '@/components/ui/page-header';
import { LoadingState } from '@/components/ui/loading-state';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Link, useRouter } from '@/i18n/navigation';
import { chicagoToday, previousWeekRange } from '@/lib/payroll-dates';
import { isValidDate } from '@/lib/payroll-export';
import { formatUsd } from '@/lib/property-pricing';
import {
  BILLING_EXCEPTION_TYPES,
  isBillingExceptionType,
  MAX_BILLING_EXCEPTIONS_RANGE_DAYS,
  type BillingExceptionType,
  type PricedNoServiceRow,
} from '@/lib/billing-exceptions';
import {
  BillingExceptionsApiError,
  useBillingExceptions,
  type BillingExceptionsFilters,
} from '@/lib/billing-exceptions-client';

const selectClass =
  'flex h-11 w-full min-h-11 rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function moneyOrUnset(value: number | null | undefined, unsetLabel: string): string {
  if (value === null || value === undefined) return unsetLabel;
  return formatUsd(value);
}

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

export default function BillingExceptionsPage() {
  const t = useTranslations();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlFrom = searchParams.get('date_from');
  const urlTo = searchParams.get('date_to');
  const rawUrlType = searchParams.get('type');
  const urlType: BillingExceptionType | '' = isBillingExceptionType(rawUrlType) ? rawUrlType : '';

  const defaults = useMemo(() => previousWeekRange(chicagoToday()), []);

  const resolvedUrlFrom = urlFrom && isValidDate(urlFrom) ? urlFrom : defaults.from;
  const resolvedUrlTo = urlTo && isValidDate(urlTo) ? urlTo : defaults.to;
  const urlKey = `${resolvedUrlFrom}|${resolvedUrlTo}|${urlType}`;

  const [syncedKey, setSyncedKey] = useState(urlKey);
  const [draftFrom, setDraftFrom] = useState(resolvedUrlFrom);
  const [draftTo, setDraftTo] = useState(resolvedUrlTo);
  const [draftType, setDraftType] = useState<BillingExceptionType | ''>(urlType);

  if (syncedKey !== urlKey) {
    setSyncedKey(urlKey);
    setDraftFrom(resolvedUrlFrom);
    setDraftTo(resolvedUrlTo);
    setDraftType(urlType);
  }

  // First visit with no valid dates in URL: seed previous Mon–Sun Chicago into URL
  useEffect(() => {
    if (urlFrom && urlTo && isValidDate(urlFrom) && isValidDate(urlTo)) return;
    const params = new URLSearchParams();
    params.set('date_from', defaults.from);
    params.set('date_to', defaults.to);
    if (urlType) params.set('type', urlType);
    router.replace(`/invoices/exceptions?${params.toString()}`);
  }, [urlFrom, urlTo, urlType, defaults, router]);

  const filters: BillingExceptionsFilters | null =
    urlFrom && urlTo && isValidDate(urlFrom) && isValidDate(urlTo)
      ? {
          dateFrom: urlFrom,
          dateTo: urlTo,
          type: urlType || null,
        }
      : null;

  const { data, isLoading, isFetching, error, refetch } = useBillingExceptions(filters);

  const applyFilters = useCallback(() => {
    if (!isValidDate(draftFrom) || !isValidDate(draftTo) || draftFrom > draftTo) {
      toast.error(t('billingExceptions_error_range'));
      return;
    }
    const spanDays = Math.round((Date.parse(draftTo) - Date.parse(draftFrom)) / 86_400_000);
    if (spanDays > MAX_BILLING_EXCEPTIONS_RANGE_DAYS) {
      toast.error(t('billingExceptions_error_range'));
      return;
    }
    const params = new URLSearchParams();
    params.set('date_from', draftFrom);
    params.set('date_to', draftTo);
    if (draftType) params.set('type', draftType);
    router.push(`/invoices/exceptions?${params.toString()}`);
  }, [draftFrom, draftTo, draftType, router, t]);

  const loadErrorMessage = useMemo(() => {
    if (!error) return null;
    if (error instanceof BillingExceptionsApiError && error.status === 400) {
      return t('billingExceptions_error_range');
    }
    return t('billingExceptions_error_load');
  }, [error, t]);

  const formatReason = useCallback(
    (row: PricedNoServiceRow) => {
      if (row.reason === 'route_stop') {
        return t('billingExceptions_reasonRoute', { routeName: row.routeName || '—' });
      }
      return t('billingExceptions_reasonJob', { status: row.jobStatus || '—' });
    },
    [t],
  );

  const activeType = data?.type ?? (urlType || null);
  const showSection = (section: BillingExceptionType) => !activeType || activeType === section;

  const activeCount = useMemo(() => {
    if (!data) return 0;
    if (!activeType) return data.counts.total;
    if (activeType === 'unpriced_service') return data.counts.unpricedService;
    if (activeType === 'priced_no_service') return data.counts.pricedNoService;
    if (activeType === 'inactive_serviced') return data.counts.inactiveServiced;
    return data.counts.wowVariance;
  }, [data, activeType]);

  const isClean = Boolean(data) && activeCount === 0;

  return (
    <EntitlementGate resource="report" action="view">
      <div className="space-y-6" data-testid="billing-exceptions-page">
        <PageHeader
          title={t('billingExceptions_title')}
          description={t('billingExceptions_description')}
        />

        {/* Filters */}
        <Card>
          <CardHeader>
            <CardTitle>{t('applyFilters')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                applyFilters();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="exceptions-date-from">{t('dateFrom')}</Label>
                <Input
                  id="exceptions-date-from"
                  type="date"
                  className="min-h-11"
                  value={draftFrom}
                  onChange={(e) => setDraftFrom(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="exceptions-date-to">{t('dateTo')}</Label>
                <Input
                  id="exceptions-date-to"
                  type="date"
                  className="min-h-11"
                  value={draftTo}
                  onChange={(e) => setDraftTo(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="exceptions-type">{t('billingExceptions_typeLabel')}</Label>
                <select
                  id="exceptions-type"
                  className={selectClass}
                  value={draftType}
                  onChange={(e) =>
                    setDraftType(
                      isBillingExceptionType(e.target.value) ? e.target.value : '',
                    )
                  }
                >
                  <option value="">{t('billingExceptions_typeAll')}</option>
                  {BILLING_EXCEPTION_TYPES.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === 'unpriced_service'
                        ? t('billingExceptions_unpricedTitle')
                        : opt === 'priced_no_service'
                          ? t('billingExceptions_pricedNoServiceTitle')
                          : opt === 'inactive_serviced'
                            ? t('billingExceptions_inactiveServicedTitle')
                            : t('billingExceptions_wowTitle')}
                    </option>
                  ))}
                </select>
              </div>

              <Button
                type="submit"
                className="min-h-11 w-full lg:w-auto"
                disabled={isFetching}
                data-testid="exceptions-apply"
              >
                {isFetching ? t('loading') : t('applyFilters')}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Loading */}
        {isLoading || (!data && !error) ? (
          <LoadingState size="sm" padded={false} className="py-8" />
        ) : loadErrorMessage ? (
          /* Error */
          <Card role="alert" data-testid="exceptions-error">
            <CardContent className="flex flex-col gap-3 py-6 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden="true" />
                <p className="text-sm text-destructive">{loadErrorMessage}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 shrink-0"
                onClick={() => refetch()}
                data-testid="exceptions-retry"
              >
                <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('billingExceptions_retry')}
              </Button>
            </CardContent>
          </Card>
        ) : data ? (
          <>
            {/* Summary cards */}
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4" data-testid="exceptions-summary">
              <Card data-testid="summary-unpriced">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t('billingExceptions_unpricedTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold tabular-nums">{data.counts.unpricedService}</p>
                </CardContent>
              </Card>

              <Card data-testid="summary-priced-no-service">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t('billingExceptions_pricedNoServiceTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold tabular-nums">{data.counts.pricedNoService}</p>
                </CardContent>
              </Card>

              <Card data-testid="summary-inactive-serviced">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t('billingExceptions_inactiveServicedTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold tabular-nums">{data.counts.inactiveServiced}</p>
                </CardContent>
              </Card>

              <Card data-testid="summary-wow-variance">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {t('billingExceptions_wowTitle')}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold tabular-nums">{data.counts.wowVariance}</p>
                </CardContent>
              </Card>
            </div>

            {/* Everything clean state */}
            {isClean ? (
              <Card data-testid="exceptions-clean">
                <CardContent className="flex flex-col items-center justify-center gap-2 py-10 text-center">
                  <CheckCircle2 className="h-8 w-8 text-emerald-600" aria-hidden="true" />
                  <h2 className="text-lg font-semibold">{t('billingExceptions_cleanTitle')}</h2>
                  <p className="text-sm text-muted-foreground">
                    {t('billingExceptions_cleanBody', {
                      dateFrom: data.dateFrom,
                      dateTo: data.dateTo,
                    })}
                  </p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-6">
                {/* 1. Serviced without a price */}
                {showSection('unpriced_service') && (
                  <Card data-testid="section-unpriced-service">
                    <CardHeader>
                      <div className="flex items-center gap-2">
                        <CardTitle>{t('billingExceptions_unpricedTitle')}</CardTitle>
                        <Badge variant="secondary" className="tabular-nums">
                          {data.counts.unpricedService}
                        </Badge>
                      </div>
                      <CardDescription>{t('billingExceptions_unpricedDesc')}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {data.unpricedService.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          {t('billingExceptions_sectionEmpty')}
                        </p>
                      ) : (
                        <>
                          <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b text-left text-muted-foreground">
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_date')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_customer')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_address')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_route')}
                                  </th>
                                  <th scope="col" className="pb-2 text-right font-medium">
                                    <span className="sr-only">Links</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {data.unpricedService.map((row) => (
                                  <tr key={row.jobId} className="border-b last:border-0">
                                    <td className="py-3 pr-4 tabular-nums">{row.scheduledDate}</td>
                                    <td className="py-3 pr-4 font-medium">{row.customerName || '—'}</td>
                                    <td className="py-3 pr-4 text-muted-foreground">
                                      {row.address || '—'}
                                    </td>
                                    <td className="py-3 pr-4">{row.routeName || '—'}</td>
                                    <td className="py-3 text-right">
                                      <div className="inline-flex items-center gap-3">
                                        <Link
                                          href={`/properties/${row.propertyId}`}
                                          className="text-primary underline-offset-4 hover:underline"
                                        >
                                          {t('billingExceptions_viewProperty')}
                                        </Link>
                                        <Link
                                          href={`/jobs/${row.jobId}`}
                                          className="text-primary underline-offset-4 hover:underline"
                                        >
                                          {t('billingExceptions_viewJob')}
                                        </Link>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="space-y-3 md:hidden">
                            {data.unpricedService.map((row) => (
                              <div
                                key={row.jobId}
                                className="rounded-lg border p-3 text-sm space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium">{row.customerName || '—'}</span>
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    {row.scheduledDate}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {row.address || '—'}
                                  {row.routeName ? ` · ${row.routeName}` : ''}
                                </p>
                                <div className="flex flex-wrap gap-2 pt-1">
                                  <Button variant="outline" size="sm" className="min-h-11" asChild>
                                    <Link href={`/properties/${row.propertyId}`}>
                                      {t('billingExceptions_viewProperty')}
                                    </Link>
                                  </Button>
                                  <Button variant="outline" size="sm" className="min-h-11" asChild>
                                    <Link href={`/jobs/${row.jobId}`}>
                                      {t('billingExceptions_viewJob')}
                                    </Link>
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* 2. Priced without service */}
                {showSection('priced_no_service') && (
                  <Card data-testid="section-priced-no-service">
                    <CardHeader>
                      <div className="flex items-center gap-2">
                        <CardTitle>{t('billingExceptions_pricedNoServiceTitle')}</CardTitle>
                        <Badge variant="secondary" className="tabular-nums">
                          {data.counts.pricedNoService}
                        </Badge>
                      </div>
                      <CardDescription>{t('billingExceptions_pricedNoServiceDesc')}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      {data.pricedNoService.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          {t('billingExceptions_sectionEmpty')}
                        </p>
                      ) : (
                        <>
                          <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b text-left text-muted-foreground">
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_customer')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_address')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_price')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_reason')}
                                  </th>
                                  <th scope="col" className="pb-2 text-right font-medium">
                                    <span className="sr-only">Links</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {data.pricedNoService.map((row) => (
                                  <tr key={row.propertyId} className="border-b last:border-0">
                                    <td className="py-3 pr-4 font-medium">{row.customerName || '—'}</td>
                                    <td className="py-3 pr-4 text-muted-foreground">
                                      {row.address || '—'}
                                    </td>
                                    <td className="py-3 pr-4 tabular-nums">
                                      {formatUsd(row.customerPrice)}
                                    </td>
                                    <td className="py-3 pr-4">{formatReason(row)}</td>
                                    <td className="py-3 text-right">
                                      <div className="inline-flex items-center gap-3">
                                        <Link
                                          href={`/properties/${row.propertyId}`}
                                          className="text-primary underline-offset-4 hover:underline"
                                        >
                                          {t('billingExceptions_viewProperty')}
                                        </Link>
                                        {row.jobId && (
                                          <Link
                                            href={`/jobs/${row.jobId}`}
                                            className="text-primary underline-offset-4 hover:underline"
                                          >
                                            {t('billingExceptions_viewJob')}
                                          </Link>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="space-y-3 md:hidden">
                            {data.pricedNoService.map((row) => (
                              <div
                                key={row.propertyId}
                                className="rounded-lg border p-3 text-sm space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium">{row.customerName || '—'}</span>
                                  <span className="font-medium tabular-nums">
                                    {formatUsd(row.customerPrice)}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground">{row.address || '—'}</p>
                                <p className="text-xs">{formatReason(row)}</p>
                                <div className="flex flex-wrap gap-2 pt-1">
                                  <Button variant="outline" size="sm" className="min-h-11" asChild>
                                    <Link href={`/properties/${row.propertyId}`}>
                                      {t('billingExceptions_viewProperty')}
                                    </Link>
                                  </Button>
                                  {row.jobId && (
                                    <Button variant="outline" size="sm" className="min-h-11" asChild>
                                      <Link href={`/jobs/${row.jobId}`}>
                                        {t('billingExceptions_viewJob')}
                                      </Link>
                                    </Button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* 3. Inactive client with service */}
                {showSection('inactive_serviced') && (
                  <Card data-testid="section-inactive-serviced">
                    <CardHeader>
                      <div className="flex items-center gap-2">
                        <CardTitle>{t('billingExceptions_inactiveServicedTitle')}</CardTitle>
                        <Badge variant="secondary" className="tabular-nums">
                          {data.counts.inactiveServiced}
                        </Badge>
                      </div>
                      <CardDescription>
                        {t('billingExceptions_inactiveServicedDesc')}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {data.inactiveServiced.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          {t('billingExceptions_sectionEmpty')}
                        </p>
                      ) : (
                        <>
                          <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b text-left text-muted-foreground">
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_date')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_customer')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_address')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_route')}
                                  </th>
                                  <th scope="col" className="pb-2 text-right font-medium">
                                    <span className="sr-only">Links</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {data.inactiveServiced.map((row) => (
                                  <tr key={row.jobId} className="border-b last:border-0">
                                    <td className="py-3 pr-4 tabular-nums">{row.scheduledDate}</td>
                                    <td className="py-3 pr-4 font-medium">{row.customerName || '—'}</td>
                                    <td className="py-3 pr-4 text-muted-foreground">
                                      {row.address || '—'}
                                    </td>
                                    <td className="py-3 pr-4">{row.routeName || '—'}</td>
                                    <td className="py-3 text-right">
                                      <div className="inline-flex items-center gap-3">
                                        <Link
                                          href={`/properties/${row.propertyId}`}
                                          className="text-primary underline-offset-4 hover:underline"
                                        >
                                          {t('billingExceptions_viewProperty')}
                                        </Link>
                                        <Link
                                          href={`/jobs/${row.jobId}`}
                                          className="text-primary underline-offset-4 hover:underline"
                                        >
                                          {t('billingExceptions_viewJob')}
                                        </Link>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>

                          <div className="space-y-3 md:hidden">
                            {data.inactiveServiced.map((row) => (
                              <div
                                key={row.jobId}
                                className="rounded-lg border p-3 text-sm space-y-2"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-medium">{row.customerName || '—'}</span>
                                  <span className="text-xs text-muted-foreground tabular-nums">
                                    {row.scheduledDate}
                                  </span>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {row.address || '—'}
                                  {row.routeName ? ` · ${row.routeName}` : ''}
                                </p>
                                <div className="flex flex-wrap gap-2 pt-1">
                                  <Button variant="outline" size="sm" className="min-h-11" asChild>
                                    <Link href={`/properties/${row.propertyId}`}>
                                      {t('billingExceptions_viewProperty')}
                                    </Link>
                                  </Button>
                                  <Button variant="outline" size="sm" className="min-h-11" asChild>
                                    <Link href={`/jobs/${row.jobId}`}>
                                      {t('billingExceptions_viewJob')}
                                    </Link>
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* 4. Week-over-week variance */}
                {showSection('wow_variance') && (
                  <Card data-testid="section-wow-variance">
                    <CardHeader>
                      <div className="flex items-center gap-2">
                        <CardTitle>{t('billingExceptions_wowTitle')}</CardTitle>
                        <Badge variant="secondary" className="tabular-nums">
                          {data.counts.wowVariance}
                        </Badge>
                      </div>
                      <CardDescription>
                        {t('billingExceptions_wowDesc', {
                          prevFrom: data.previousDateFrom,
                          prevTo: data.previousDateTo,
                        })}
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      {data.wowVariance.length === 0 ? (
                        <p className="text-sm text-muted-foreground">
                          {t('billingExceptions_sectionEmpty')}
                        </p>
                      ) : (
                        <>
                          <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="border-b text-left text-muted-foreground">
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_customer')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_visits')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_custPriceChange')}
                                  </th>
                                  <th scope="col" className="pb-2 pr-4 font-medium">
                                    {t('billingExceptions_col_techPayChange')}
                                  </th>
                                  <th scope="col" className="pb-2 text-right font-medium">
                                    <span className="sr-only">Links</span>
                                  </th>
                                </tr>
                              </thead>
                              <tbody>
                                {data.wowVariance.map((row) => {
                                  const unset = t('billingExceptions_unset');
                                  return (
                                    <tr key={row.propertyId} className="border-b last:border-0">
                                      <td className="py-3 pr-4">
                                        <div className="font-medium">{row.customerName || '—'}</div>
                                        {row.address && (
                                          <div className="text-xs text-muted-foreground">
                                            {row.address}
                                          </div>
                                        )}
                                      </td>
                                      <td className="py-3 pr-4 tabular-nums">
                                        {row.previousVisits} → {row.currentVisits} (
                                        {formatDelta(row.visitDelta)})
                                      </td>
                                      <td className="py-3 pr-4 tabular-nums">
                                        {moneyOrUnset(row.previousCustomerPrice, unset)} →{' '}
                                        {moneyOrUnset(row.currentCustomerPrice, unset)}
                                      </td>
                                      <td className="py-3 pr-4 tabular-nums">
                                        {moneyOrUnset(row.previousTechnicianPay, unset)} →{' '}
                                        {moneyOrUnset(row.currentTechnicianPay, unset)}
                                      </td>
                                      <td className="py-3 text-right">
                                        <Link
                                          href={`/properties/${row.propertyId}`}
                                          className="text-primary underline-offset-4 hover:underline"
                                        >
                                          {t('billingExceptions_viewProperty')}
                                        </Link>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          <div className="space-y-3 md:hidden">
                            {data.wowVariance.map((row) => {
                              const unset = t('billingExceptions_unset');
                              return (
                                <div
                                  key={row.propertyId}
                                  className="rounded-lg border p-3 text-sm space-y-1.5"
                                >
                                  <div className="font-medium">{row.customerName || '—'}</div>
                                  {row.address && (
                                    <p className="text-xs text-muted-foreground">{row.address}</p>
                                  )}
                                  <p className="text-xs tabular-nums">
                                    {t('billingExceptions_col_visits')}: {row.previousVisits} →{' '}
                                    {row.currentVisits} ({formatDelta(row.visitDelta)})
                                  </p>
                                  <p className="text-xs tabular-nums">
                                    {t('billingExceptions_col_custPriceChange')}:{' '}
                                    {moneyOrUnset(row.previousCustomerPrice, unset)} →{' '}
                                    {moneyOrUnset(row.currentCustomerPrice, unset)}
                                  </p>
                                  <p className="text-xs tabular-nums">
                                    {t('billingExceptions_col_techPayChange')}:{' '}
                                    {moneyOrUnset(row.previousTechnicianPay, unset)} →{' '}
                                    {moneyOrUnset(row.currentTechnicianPay, unset)}
                                  </p>
                                  <div className="pt-1">
                                    <Button variant="outline" size="sm" className="min-h-11" asChild>
                                      <Link href={`/properties/${row.propertyId}`}>
                                        {t('billingExceptions_viewProperty')}
                                      </Link>
                                    </Button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </>
        ) : null}
      </div>
    </EntitlementGate>
  );
}
