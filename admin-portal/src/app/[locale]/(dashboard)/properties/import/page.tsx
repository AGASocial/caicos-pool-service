'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { AlertCircle, AlertTriangle, ArrowLeft, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { EntitlementGate } from '@/components/EntitlementGate';
import { useIsReadOnly } from '@/lib/company-access-queries';
import { formatUsd } from '@/lib/property-pricing';

type ImportRowError = {
  row: number;
  property_id: string | null;
  field: string;
  code: string;
  message: string;
};

type FieldDiff = {
  field: string;
  old_value: string | number | boolean | null;
  new_value: string | number | boolean | null;
};

type ImportChange = {
  row: number;
  property_id: string;
  customer_name: string;
  address: string;
  fields: FieldDiff[];
};

type PlannedImportRow = {
  property_id: string;
  patch: Record<string, unknown>;
};

type PreviewResponse = {
  preview_token: string;
  summary: {
    totalRows: number;
    validChangesCount: number;
    errorRowsCount: number;
    unchangedCount: number;
  };
  warnings: {
    unknownColumns: string[];
  };
  errors: ImportRowError[];
  changes: ImportChange[];
  plannedRows: PlannedImportRow[];
};

type ApplyResult = {
  batch_id: string;
  updated_count: number;
};

function formatDiffValue(field: string, value: string | number | boolean | null): string {
  if (value === null || value === undefined) return '—';
  if (field === 'customer_price' || field === 'technician_pay') {
    return formatUsd(value, '—');
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return String(value);
}

/**
 * KAN-160: Excel / CSV import of properties and prices.
 * Upload -> Preview (valid changes + per-row errors) -> Confirm -> Result.
 */
export default function PropertyImportPage() {
  const t = useTranslations();
  const isReadOnly = useIsReadOnly();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'preview' | 'apply' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [staleError, setStaleError] = useState(false);
  const [result, setResult] = useState<ApplyResult | null>(null);

  function translateRowError(err: ImportRowError): string {
    switch (err.code) {
      case 'UNKNOWN_PROPERTY':
        return t('propertyImport_err_unknownProperty');
      case 'DUPLICATE_PROPERTY_ID':
        return t('propertyImport_err_duplicateProperty');
      case 'INVALID_PRICE':
        return t('propertyImport_err_invalidPrice');
      case 'REQUIRED_FIELD_CLEARED':
        return t('propertyImport_err_requiredField');
      default:
        return err.message;
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0] ?? null;
    setFile(picked);
    setPreview(null);
    setConfirming(false);
    setError(null);
    setStaleError(false);
    setResult(null);
  }

  function handleReset() {
    setFile(null);
    setPreview(null);
    setConfirming(false);
    setError(null);
    setStaleError(false);
    setResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handlePreview(e: React.FormEvent) {
    e.preventDefault();
    if (!file || isReadOnly || busy) return;
    setError(null);
    setStaleError(false);
    setResult(null);
    setConfirming(false);
    setBusy('preview');

    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/properties/import/preview', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        setPreview(null);
        if (data.code === 'SCHEMA_PENDING') {
          setError(t('pricing_schemaPending'));
        } else if (data.code === 'READ_ONLY') {
          setError(t('propertyImport_readOnlyNotice'));
        } else {
          setError(typeof data.error === 'string' ? data.error : res.statusText);
        }
        return;
      }
      setPreview(data as unknown as PreviewResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview import');
    } finally {
      setBusy(null);
    }
  }

  async function handleApply() {
    if (!preview || preview.plannedRows.length === 0 || isReadOnly || busy) return;
    setError(null);
    setStaleError(false);
    setBusy('apply');

    try {
      const res = await fetch('/api/properties/import/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          preview_token: preview.preview_token,
          rows: preview.plannedRows,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        if (res.status === 409 || data.code === 'STALE_PREVIEW') {
          setStaleError(true);
          setPreview(null);
          setConfirming(false);
          return;
        }
        if (data.code === 'SCHEMA_PENDING') {
          setError(t('pricing_schemaPending'));
        } else if (data.code === 'READ_ONLY') {
          setError(t('propertyImport_readOnlyNotice'));
        } else {
          setError(typeof data.error === 'string' ? data.error : res.statusText);
        }
        setConfirming(false);
        return;
      }
      setResult({
        batch_id: String(data.batch_id ?? ''),
        updated_count: Number(data.updated_count ?? 0),
      });
      setPreview(null);
      setConfirming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply import');
    } finally {
      setBusy(null);
    }
  }

  return (
    <EntitlementGate resource="property" action="edit">
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <Button variant="ghost" size="icon" asChild className="min-h-11 min-w-11 shrink-0">
              <Link href="/properties" aria-label={t('propertyImport_backToProperties')}>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
            <PageHeader
              className="min-w-0 flex-1"
              title={t('propertyImport_title')}
              description={t('propertyImport_description')}
            />
          </div>
          <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto shrink-0">
            <Link href="/properties">{t('propertyImport_backToProperties')}</Link>
          </Button>
        </div>

        {isReadOnly && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
            data-testid="import-readonly-banner"
          >
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>{t('propertyImport_readOnlyNotice')}</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
            data-testid="import-error"
          >
            <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {staleError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
            data-testid="import-stale-error"
          >
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>{t('propertyImport_staleError')}</span>
          </div>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t('propertyImport_stepUpload')}</CardTitle>
            <CardDescription>{t('propertyImport_fileHint')}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handlePreview} className="space-y-4" data-testid="import-upload-form">
              <div className="space-y-2">
                <Label htmlFor="property-import-file">{t('propertyImport_fileLabel')}</Label>
                <input
                  ref={fileInputRef}
                  id="property-import-file"
                  type="file"
                  accept=".xlsx,.csv"
                  disabled={isReadOnly || busy !== null}
                  onChange={handleFileChange}
                  data-testid="import-file-input"
                  className="block w-full min-h-11 rounded-md border border-input bg-transparent px-3 py-2 text-sm file:mr-4 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:font-medium"
                />
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Button
                  type="submit"
                  disabled={!file || isReadOnly || busy !== null}
                  className="min-h-11 w-full sm:w-auto"
                  data-testid="import-preview-button"
                >
                  {busy === 'preview' && (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  )}
                  {busy === 'preview'
                    ? t('propertyImport_previewing')
                    : t('propertyImport_previewButton')}
                </Button>

                <Button asChild variant="outline" className="min-h-11 w-full sm:w-auto">
                  <a href="/api/properties/export?format=xlsx" download data-testid="import-download-current">
                    <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t('propertyImport_downloadCurrent')}
                  </a>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {result && (
          <Card className="border-green-600/40" data-testid="import-result">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden="true" />
                {t('propertyImport_resultTitle')}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="space-y-1">
                <p data-testid="import-result-summary">
                  {t('propertyImport_resultSummary', { count: result.updated_count })}
                </p>
                <p>
                  <span className="text-muted-foreground">{t('propertyImport_batchId')}:</span>{' '}
                  <span className="font-mono break-all" data-testid="import-batch-id">
                    {result.batch_id}
                  </span>
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button asChild className="min-h-11 w-full sm:w-auto">
                  <Link href="/properties">{t('propertyImport_backToProperties')}</Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 w-full sm:w-auto"
                  onClick={handleReset}
                  data-testid="import-another-button"
                >
                  {t('propertyImport_importAnother')}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {preview && (
          <Card data-testid="import-preview">
            <CardHeader>
              <CardTitle className="text-base">{t('propertyImport_stepPreview')}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {preview.warnings.unknownColumns.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
                  data-testid="import-unknown-columns"
                >
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <span>
                    {t('propertyImport_unknownColumns', {
                      columns: preview.warnings.unknownColumns.join(', '),
                    })}
                  </span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-md border p-3" data-testid="import-summary-valid">
                  <p className="text-xs text-muted-foreground">{t('propertyImport_card_valid')}</p>
                  <p className="text-2xl font-semibold tabular-nums">
                    {preview.summary.validChangesCount}
                  </p>
                </div>
                <div className="rounded-md border p-3" data-testid="import-summary-errors">
                  <p className="text-xs text-muted-foreground">{t('propertyImport_card_errors')}</p>
                  <p className="text-2xl font-semibold tabular-nums">
                    {preview.summary.errorRowsCount}
                  </p>
                </div>
                <div className="rounded-md border p-3" data-testid="import-summary-unchanged">
                  <p className="text-xs text-muted-foreground">{t('propertyImport_card_unchanged')}</p>
                  <p className="text-2xl font-semibold tabular-nums">
                    {preview.summary.unchangedCount}
                  </p>
                </div>
              </div>

              {preview.errors.length > 0 && (
                <div className="space-y-2" data-testid="import-errors-section">
                  <h2 className="text-sm font-semibold text-destructive">
                    {t('propertyImport_errorsTitle')} ({preview.errors.length})
                  </h2>

                  {/* Mobile stacked cards */}
                  <div className="space-y-2 md:hidden">
                    {preview.errors.map((err, idx) => (
                      <div
                        key={`${err.row}-${err.field}-${idx}`}
                        className="rounded-md border border-destructive/30 p-3 text-sm space-y-1"
                        data-testid="import-error-card"
                      >
                        <p className="font-medium">
                          {t('propertyImport_col_row')} {err.row} · {err.field}
                        </p>
                        {err.property_id && (
                          <p className="font-mono text-xs text-muted-foreground break-all">
                            {err.property_id}
                          </p>
                        )}
                        <p className="text-destructive">{translateRowError(err)}</p>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2 pr-4 font-medium">{t('propertyImport_col_row')}</th>
                          <th className="py-2 pr-4 font-medium">{t('propertyImport_col_property')}</th>
                          <th className="py-2 pr-4 font-medium">{t('propertyImport_col_field')}</th>
                          <th className="py-2 font-medium">{t('propertyImport_col_error')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.errors.map((err, idx) => (
                          <tr
                            key={`${err.row}-${err.field}-${idx}`}
                            className="border-b last:border-0"
                            data-testid="import-error-row"
                          >
                            <td className="py-2 pr-4 tabular-nums">{err.row}</td>
                            <td className="py-2 pr-4 font-mono text-xs">
                              {err.property_id ?? '—'}
                            </td>
                            <td className="py-2 pr-4 font-mono text-xs">{err.field}</td>
                            <td className="py-2 text-destructive">{translateRowError(err)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {preview.changes.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="import-no-valid-changes">
                  {t('propertyImport_noValidChanges')}
                </p>
              ) : (
                <div className="space-y-2" data-testid="import-changes-section">
                  <h2 className="text-sm font-semibold">
                    {t('propertyImport_changesTitle')} ({preview.changes.length})
                  </h2>

                  {/* Mobile stacked cards */}
                  <div className="space-y-2 md:hidden">
                    {preview.changes.map((chg) => (
                      <div
                        key={chg.property_id}
                        className="rounded-md border p-3 text-sm space-y-1"
                        data-testid="import-change-card"
                      >
                        <p className="font-medium">{chg.customer_name}</p>
                        <p className="text-xs text-muted-foreground">{chg.address}</p>
                        <ul className="space-y-1 pt-1">
                          {chg.fields.map((f) => (
                            <li key={f.field} className="text-xs">
                              <span className="font-mono text-muted-foreground">{f.field}:</span>{' '}
                              {formatDiffValue(f.field, f.old_value)} →{' '}
                              <span className="font-medium">
                                {formatDiffValue(f.field, f.new_value)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b text-left text-muted-foreground">
                          <th className="py-2 pr-4 font-medium">{t('propertyImport_col_property')}</th>
                          <th className="py-2 pr-4 font-medium">{t('propertyImport_col_field')}</th>
                          <th className="py-2 font-medium">{t('propertyImport_col_change')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.changes.flatMap((chg) =>
                          chg.fields.map((f) => (
                            <tr
                              key={`${chg.property_id}-${f.field}`}
                              className="border-b last:border-0"
                              data-testid="import-change-row"
                            >
                              <td className="py-2 pr-4">
                                <span className="font-medium">{chg.customer_name}</span>
                                {chg.address && (
                                  <span className="block text-xs text-muted-foreground">
                                    {chg.address}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 pr-4 font-mono text-xs">{f.field}</td>
                              <td className="py-2 tabular-nums">
                                {formatDiffValue(f.field, f.old_value)} →{' '}
                                <span className="font-medium">
                                  {formatDiffValue(f.field, f.new_value)}
                                </span>
                              </td>
                            </tr>
                          )),
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {!confirming ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy !== null}
                    onClick={handleReset}
                    className="min-h-11 w-full sm:w-auto"
                    data-testid="import-cancel-button"
                  >
                    {t('propertyImport_cancel')}
                  </Button>
                  <Button
                    type="button"
                    disabled={
                      preview.summary.validChangesCount === 0 || isReadOnly || busy !== null
                    }
                    onClick={() => setConfirming(true)}
                    className="min-h-11 w-full sm:w-auto"
                    data-testid="import-apply-button"
                  >
                    {t('propertyImport_applyButton', {
                      count: preview.summary.validChangesCount,
                    })}
                  </Button>
                </div>
              ) : (
                <div
                  className="space-y-3 rounded-md border border-destructive/40 p-4"
                  data-testid="import-confirm-box"
                >
                  <p className="text-sm">
                    {t('propertyImport_confirmText', {
                      count: preview.summary.validChangesCount,
                    })}
                  </p>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button
                      type="button"
                      disabled={busy !== null}
                      onClick={handleApply}
                      className="min-h-11 w-full sm:w-auto"
                      data-testid="import-confirm-apply"
                    >
                      {busy === 'apply' && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                      )}
                      {busy === 'apply'
                        ? t('propertyImport_applying')
                        : t('propertyImport_confirmApply')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => setConfirming(false)}
                      className="min-h-11 w-full sm:w-auto"
                      data-testid="import-confirm-cancel"
                    >
                      {t('propertyImport_cancel')}
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </EntitlementGate>
  );
}
