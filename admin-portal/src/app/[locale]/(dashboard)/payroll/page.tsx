'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { toast } from 'sonner';
import { AlertTriangle, Download, FileSpreadsheet, Loader2 } from 'lucide-react';
import { EntitlementGate } from '@/components/EntitlementGate';
import { PageHeader } from '@/components/ui/page-header';
import { LoadingState } from '@/components/ui/loading-state';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Link, useRouter } from '@/i18n/navigation';
import { useTeam } from '@/lib/team';
import { useRoutes } from '@/lib/data-queries';
import { chicagoToday, previousWeekRange } from '@/lib/payroll-dates';
import {
  downloadPayroll,
  PayrollApiError,
  usePayrollPreview,
  type PayrollFilters,
} from '@/lib/payroll';
import { formatUsd } from '@/lib/property-pricing';
import { isValidDate } from '@/lib/payroll-export';
import { cn } from '@/lib/utils';

const ROWS_PER_PAGE = 100;
const selectClass =
  'flex h-11 w-full min-h-[44px] rounded-md border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function moneyOrUnset(value: number | null | undefined, unsetLabel: string): string {
  if (value === null || value === undefined) return unsetLabel;
  return formatUsd(value);
}

export default function PayrollPage() {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlFrom = searchParams.get('date_from');
  const urlTo = searchParams.get('date_to');
  const urlTech = searchParams.get('technician_id') || '';
  const urlRoute = searchParams.get('route_id') || '';

  const defaults = useMemo(() => previousWeekRange(chicagoToday()), []);

  // Seed draft filters from URL (or previous week when dates are missing).
  const [draftFrom, setDraftFrom] = useState(urlFrom && isValidDate(urlFrom) ? urlFrom : defaults.from);
  const [draftTo, setDraftTo] = useState(urlTo && isValidDate(urlTo) ? urlTo : defaults.to);
  const [draftTech, setDraftTech] = useState(urlTech);
  const [draftRoute, setDraftRoute] = useState(urlRoute);
  const [page, setPage] = useState(1);
  const [downloading, setDownloading] = useState<'csv' | 'xlsx' | null>(null);

  // First visit: put default range in the URL so the view is shareable.
  useEffect(() => {
    if (urlFrom && urlTo && isValidDate(urlFrom) && isValidDate(urlTo)) return;
    const params = new URLSearchParams();
    params.set('date_from', defaults.from);
    params.set('date_to', defaults.to);
    if (urlTech) params.set('technician_id', urlTech);
    if (urlRoute) params.set('route_id', urlRoute);
    router.replace(`/payroll?${params.toString()}`);
  }, [urlFrom, urlTo, urlTech, urlRoute, defaults, router]);

  useEffect(() => {
    if (urlFrom && isValidDate(urlFrom)) setDraftFrom(urlFrom);
    if (urlTo && isValidDate(urlTo)) setDraftTo(urlTo);
    setDraftTech(urlTech);
    setDraftRoute(urlRoute);
    setPage(1);
  }, [urlFrom, urlTo, urlTech, urlRoute]);

  const filters: PayrollFilters | null =
    urlFrom && urlTo && isValidDate(urlFrom) && isValidDate(urlTo)
      ? {
          dateFrom: urlFrom,
          dateTo: urlTo,
          technicianId: urlTech || null,
          routeId: urlRoute || null,
        }
      : null;

  const { data, isLoading, isFetching, error, refetch } = usePayrollPreview(filters);
  const { data: teamMembers = [] } = useTeam();
  const { data: routesResult } = useRoutes();
  const routes = (routesResult?.data ?? []) as { id: string; name: string }[];

  const technicians = useMemo(
    () =>
      teamMembers
        .filter((m) => (m.role ?? '').toLowerCase() === 'technician')
        .slice()
        .sort((a, b) => a.full_name.localeCompare(b.full_name)),
    [teamMembers],
  );

  const applyFilters = useCallback(() => {
    if (!isValidDate(draftFrom) || !isValidDate(draftTo) || draftFrom > draftTo) {
      toast.error(t('payroll_error_range'));
      return;
    }
    const spanDays = (Date.parse(draftTo) - Date.parse(draftFrom)) / 86_400_000;
    if (spanDays > 93) {
      toast.error(t('payroll_error_range'));
      return;
    }
    const params = new URLSearchParams();
    params.set('date_from', draftFrom);
    params.set('date_to', draftTo);
    if (draftTech) params.set('technician_id', draftTech);
    if (draftRoute) params.set('route_id', draftRoute);
    router.push(`/payroll?${params.toString()}`);
  }, [draftFrom, draftTo, draftTech, draftRoute, router, t]);

  const loadErrorMessage = useMemo(() => {
    if (!error) return null;
    if (error instanceof PayrollApiError) {
      if (error.status === 400) return t('payroll_error_range');
      if (error.status === 404) return t('payroll_error_notFound');
      if (error.status === 422 || error.code === 'PAYROLL_TOO_LARGE') return t('payroll_error_tooLarge');
    }
    return t('payroll_error_load');
  }, [error, t]);

  const tooLarge = error instanceof PayrollApiError && (error.status === 422 || error.code === 'PAYROLL_TOO_LARGE');
  const extrasUnavailable = data?.warnings?.includes('extras_unavailable');
  const hasRows = (data?.rowCount ?? 0) > 0;
  const totals = data?.totals;
  const techTotals = data?.technicianTotals ?? [];
  const rows = data?.rows ?? [];
  const pageCount = Math.max(1, Math.ceil(rows.length / ROWS_PER_PAGE));
  const pageRows = rows.slice((page - 1) * ROWS_PER_PAGE, page * ROWS_PER_PAGE);
  const downloadsDisabled = !hasRows || !!error || !!downloading || isLoading;

  async function handleDownload(format: 'csv' | 'xlsx') {
    if (!filters || downloadsDisabled) return;
    setDownloading(format);
    try {
      await downloadPayroll(filters, format, locale);
    } catch (err) {
      if (err instanceof PayrollApiError && err.status === 422) {
        toast.error(t('payroll_error_tooLarge'));
      } else {
        toast.error(t('payroll_error_download'));
      }
    } finally {
      setDownloading(null);
    }
  }

  const exceptionsHref = `/invoices/exceptions?${new URLSearchParams({
    date_from: filters?.dateFrom ?? draftFrom,
    date_to: filters?.dateTo ?? draftTo,
  }).toString()}`;

  const downloadActions = (
    <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
      <Button
        variant="outline"
        className="w-full min-h-11 sm:w-auto"
        asChild
        data-testid="payroll-exceptions-link"
      >
        <Link href={exceptionsHref}>
          <AlertTriangle className="mr-2 h-4 w-4" aria-hidden="true" />
          {t('billingExceptions_navShort')}
        </Link>
      </Button>
      <Button
        type="button"
        variant="outline"
        className="w-full min-h-11 sm:w-auto"
        disabled={downloadsDisabled}
        aria-busy={downloading === 'csv'}
        data-testid="payroll-download-csv"
        onClick={() => handleDownload('csv')}
      >
        {downloading === 'csv' ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <Download className="mr-2 h-4 w-4" aria-hidden="true" />
        )}
        {downloading === 'csv' ? t('payroll_downloading') : t('payrollExportCsv')}
      </Button>
      <Button
        type="button"
        variant="outline"
        className="w-full min-h-11 sm:w-auto"
        disabled={downloadsDisabled}
        aria-busy={downloading === 'xlsx'}
        data-testid="payroll-download-xlsx"
        onClick={() => handleDownload('xlsx')}
      >
        {downloading === 'xlsx' ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        ) : (
          <FileSpreadsheet className="mr-2 h-4 w-4" aria-hidden="true" />
        )}
        {downloading === 'xlsx' ? t('payroll_downloading') : t('payroll_exportXlsx')}
      </Button>
    </div>
  );

  return (
    <EntitlementGate resource="report" action="view">
      <div className="space-y-6" data-testid="payroll-page">
        <PageHeader
          title={t('payroll_title')}
          description={t('payroll_description')}
          actions={downloadActions}
        />

        <Card>
          <CardHeader>
            <CardTitle>{t('payroll_filtersTitle')}</CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
              onSubmit={(e) => {
                e.preventDefault();
                applyFilters();
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="payroll-date-from">{t('dateFrom')}</Label>
                <Input
                  id="payroll-date-from"
                  name="date_from"
                  type="date"
                  autoComplete="off"
                  className="min-h-11"
                  value={draftFrom}
                  onChange={(e) => setDraftFrom(e.target.value)}
                  data-testid="payroll-date-from"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="payroll-date-to">{t('dateTo')}</Label>
                <Input
                  id="payroll-date-to"
                  name="date_to"
                  type="date"
                  autoComplete="off"
                  className="min-h-11"
                  value={draftTo}
                  onChange={(e) => setDraftTo(e.target.value)}
                  data-testid="payroll-date-to"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="payroll-technician">{t('payroll_technician')}</Label>
                <select
                  id="payroll-technician"
                  name="technician_id"
                  autoComplete="off"
                  className={selectClass}
                  value={draftTech}
                  onChange={(e) => setDraftTech(e.target.value)}
                  data-testid="payroll-technician"
                >
                  <option value="">{t('payroll_allTechnicians')}</option>
                  {technicians.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="payroll-route">{t('payroll_route')}</Label>
                <select
                  id="payroll-route"
                  name="route_id"
                  autoComplete="off"
                  className={selectClass}
                  value={draftRoute}
                  onChange={(e) => setDraftRoute(e.target.value)}
                  data-testid="payroll-route"
                >
                  <option value="">{t('payroll_allRoutes')}</option>
                  {routes.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <Button type="submit" className="min-h-11 w-full" data-testid="payroll-apply" disabled={isFetching}>
                {isFetching ? t('loading') : t('applyFilters')}
              </Button>
            </form>
          </CardContent>
        </Card>

        {extrasUnavailable && (
          <div
            role="status"
            className="rounded-md border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
            data-testid="payroll-extras-unavailable"
          >
            {t('payroll_extrasUnavailable')}
          </div>
        )}

        {loadErrorMessage && (
          <div
            role="alert"
            className="flex flex-col gap-3 rounded-md border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm"
            data-testid="payroll-error"
          >
            <p>{loadErrorMessage}</p>
            {!tooLarge && (
              <Button type="button" variant="outline" className="w-fit min-h-11" onClick={() => refetch()}>
                {t('payroll_retry')}
              </Button>
            )}
          </div>
        )}

        {(isLoading || isFetching) && !data ? (
          <LoadingState size="sm" padded={false} className="py-8" />
        ) : null}

        {!isLoading && !loadErrorMessage && data && !hasRows && (
          <Card data-testid="payroll-empty">
            <CardContent className="py-10 text-center">
              <p className="font-medium">{t('payroll_empty')}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t('payroll_emptyHint')}</p>
            </CardContent>
          </Card>
        )}

        {!loadErrorMessage && data && hasRows && totals && (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5" data-testid="payroll-summary-cards">
              <SummaryCard label={t('payroll_card_completed')} value={String(totals.completed)} />
              <SummaryCard label={t('payroll_card_technicianPay')} value={formatUsd(totals.technicianPay)} />
              <SummaryCard
                label={t('payroll_card_extras')}
                value={extrasUnavailable ? '—' : formatUsd(totals.extraTechnicianPay)}
              />
              <SummaryCard label={t('payroll_card_total')} value={formatUsd(totals.technicianTotal)} />
              <SummaryCard
                label={t('payroll_card_missingPay')}
                value={`${totals.missingTechnicianPay}`}
                highlight={totals.missingTechnicianPay > 0}
                testId="payroll-card-missing-pay"
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle>{t('payroll_totalsByTechnician')}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="pb-2 pr-3 font-medium text-muted-foreground">{t('payroll_technician')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground text-right">{t('payroll_col_jobs')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground text-right">{t('payroll_col_technicianPay')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground text-right">{t('payroll_card_extras')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground text-right">{t('payroll_col_technicianTotal')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground text-right">{t('payroll_col_customerTotal')}</th>
                        <th className="pb-2 font-medium text-muted-foreground text-right">{t('payroll_payNotSet')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {techTotals.map((row) => (
                        <tr key={row.technicianId} className="border-b last:border-0">
                          <td className="py-2 pr-3 font-medium">{row.fullName}</td>
                          <td className="py-2 pr-3 text-right">{row.completed}</td>
                          <td className="py-2 pr-3 text-right">{formatUsd(row.technicianPay)}</td>
                          <td className="py-2 pr-3 text-right">{formatUsd(row.extraTechnicianPay)}</td>
                          <td className="py-2 pr-3 text-right">{formatUsd(row.technicianTotal)}</td>
                          <td className="py-2 pr-3 text-right">{formatUsd(row.customerTotal)}</td>
                          <td className="py-2 text-right">{row.missingTechnicianPay}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-3 md:hidden">
                  {techTotals.map((row) => (
                    <li key={row.technicianId} className="rounded-md border border-border p-3">
                      <p className="font-medium">
                        {row.fullName} · {row.completed} {t('payroll_col_jobs').toLowerCase()}
                      </p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {t('payroll_col_technicianPay')} {formatUsd(row.technicianPay)} · {t('payroll_card_extras')}{' '}
                        {formatUsd(row.extraTechnicianPay)} · {t('payroll_col_technicianTotal')}{' '}
                        {formatUsd(row.technicianTotal)}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {t('payroll_col_customerTotal')} {formatUsd(row.customerTotal)} · {t('payroll_payNotSet')}:{' '}
                        {row.missingTechnicianPay}
                      </p>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>
                  {t('payroll_jobsTitle')} ({totals.completed})
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm" data-testid="payroll-rows-table">
                    <thead>
                      <tr className="border-b text-left">
                        <th className="pb-2 pr-3 font-medium text-muted-foreground">{t('payroll_technician')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground">{t('payroll_col_date')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground">{t('customer')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground">{t('payroll_route')}</th>
                        <th className="pb-2 pr-3 font-medium text-muted-foreground text-right">{t('payroll_col_customerPrice')}</th>
                        <th className="pb-2 font-medium text-muted-foreground text-right">{t('payroll_col_technicianPay')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageRows.map((row) => (
                        <tr key={row.jobId} className="border-b last:border-0 align-top">
                          <td className="py-2 pr-3">
                            <Link href={`/jobs/${row.jobId}`} className="font-medium underline-offset-2 hover:underline">
                              {row.technicianName}
                            </Link>
                          </td>
                          <td className="py-2 pr-3 whitespace-nowrap">{row.date}</td>
                          <td className="py-2 pr-3">
                            <div>{row.customer}</div>
                            <div className="text-muted-foreground">{row.address}</div>
                          </td>
                          <td className="py-2 pr-3">{row.routeName || t('payroll_noRoute')}</td>
                          <td className="py-2 pr-3 text-right">
                            <div>{moneyOrUnset(row.customerPrice, t('payroll_unset'))}</div>
                            <div className="text-muted-foreground">
                              {moneyOrUnset(row.extra_customer_price, '—')}
                            </div>
                          </td>
                          <td className="py-2 text-right">
                            {row.technicianPay === null ? (
                              <Badge variant="outline" className="gap-1">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                {t('payroll_payNotSet')}
                              </Badge>
                            ) : (
                              <div>{formatUsd(row.technicianPay)}</div>
                            )}
                            <div className="text-muted-foreground">
                              {moneyOrUnset(row.extra_technician_pay, '—')}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <ul className="space-y-3 md:hidden" data-testid="payroll-rows-cards">
                  {pageRows.map((row) => (
                    <li key={row.jobId} className="rounded-md border border-border p-3">
                      <p className="text-sm text-muted-foreground">
                        {row.date} · {row.technicianName}
                      </p>
                      <p className="font-medium">
                        <Link href={`/jobs/${row.jobId}`} className="underline-offset-2 hover:underline">
                          {row.customer || t('payroll_unset')}
                        </Link>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {row.address}
                        {row.routeName ? ` · ${row.routeName}` : ` · ${t('payroll_noRoute')}`}
                      </p>
                      <p className="mt-2 text-sm">
                        {t('payroll_col_customerPrice')} {moneyOrUnset(row.customerPrice, t('payroll_unset'))}
                        {' · '}
                        {row.technicianPay === null ? (
                          <span className="inline-flex items-center gap-1">
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            {t('payroll_payNotSet')}
                          </span>
                        ) : (
                          <>
                            {t('payroll_col_technicianPay')} {formatUsd(row.technicianPay)}
                          </>
                        )}
                      </p>
                    </li>
                  ))}
                </ul>

                {pageCount > 1 && (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-muted-foreground">
                      {t('payroll_pageOf', { page, pages: pageCount })}
                    </p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        aria-label={t('payroll_prevPage')}
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        ‹
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11"
                        aria-label={t('payroll_nextPage')}
                        disabled={page >= pageCount}
                        onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
                      >
                        ›
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </EntitlementGate>
  );
}

function SummaryCard({
  label,
  value,
  highlight,
  testId,
}: {
  label: string;
  value: string;
  highlight?: boolean;
  testId?: string;
}) {
  return (
    <Card
      className={cn(highlight && 'border-amber-500/50 bg-amber-500/5')}
      data-testid={testId}
    >
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground flex items-center gap-1.5">
          {highlight ? <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" /> : null}
          {label}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-bold tabular-nums">{value}</p>
      </CardContent>
    </Card>
  );
}
