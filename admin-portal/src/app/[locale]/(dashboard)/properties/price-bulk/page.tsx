'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { ArrowLeft } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { isOfficeRole } from '@/lib/entitlements';
import { useIsReadOnly } from '@/lib/company-access-queries';
import {
  formatUsd,
  parseAmount,
  parseAmountInput,
  toCents,
  type BulkMode,
  type PriceAmount,
  type PriceField,
} from '@/lib/property-pricing';

type PreviewItem = {
  id: string;
  customer_name: string;
  address: string | null;
  current: PriceAmount;
  next: PriceAmount;
};

type Request = {
  field: PriceField;
  match_value: PriceAmount;
  mode: BulkMode;
  amount: number;
  include_inactive: boolean;
};

type Preview = { count: number; items: PreviewItem[]; token: string; request: Request };

const selectClass = 'flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm';

/**
 * KAN-156: bulk customer price / technician pay update. Preview first (writes nothing), then apply.
 * Apply always sends the exact request + token of the last preview; editing any input discards the
 * preview, so nothing can be applied without a fresh preview of what is on screen.
 */
export default function PriceBulkPage() {
  const t = useTranslations();
  const { user, loading: authLoading } = useAuth();
  const isReadOnly = useIsReadOnly();
  const isOffice = isOfficeRole(user?.profile?.role);

  const [field, setField] = useState<PriceField>('customer_price');
  const [matchUnset, setMatchUnset] = useState(false);
  const [matchText, setMatchText] = useState('');
  const [mode, setMode] = useState<BulkMode>('add');
  const [amountText, setAmountText] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);

  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ updated_count: number; batch_id: string } | null>(null);

  // Any edit invalidates the preview and the confirm step.
  function edit<T>(setter: (value: T) => void) {
    return (value: T) => {
      setter(value);
      setPreview(null);
      setConfirming(false);
      setError(null);
    };
  }

  function buildRequest(): Request | null {
    const match = matchUnset ? { ok: true as const, value: null } : parseAmount(parseAmountInput(matchText), 'match');
    if (!match.ok || (!matchUnset && match.value === null)) {
      setError(t('pricing_invalidAmount'));
      return null;
    }
    // "Add" takes a signed delta ("-0.50" subtracts); "set" takes an absolute amount >= 0.
    const amount = amountText.trim() === '' ? NaN : Number(amountText);
    const cents = toCents(amount);
    if (cents === null || (mode === 'set' && cents < 0) || (mode === 'add' && cents === 0)) {
      setError(t('pricing_invalidAmount'));
      return null;
    }
    if (mode === 'add' && match.value === null) {
      setError(t('pricing_bulk_addNeedsMatch'));
      return null;
    }
    return { field, match_value: match.value, mode, amount: cents / 100, include_inactive: includeInactive };
  }

  async function post(path: string, body: unknown) {
    const res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { res, data };
  }

  function errorText(data: Record<string, unknown>, fallback: string): string {
    if (data.code === 'SCHEMA_PENDING') return t('pricing_schemaPending');
    if (data.code === 'STALE_PREVIEW') return t('pricing_bulk_stale');
    return typeof data.error === 'string' ? data.error : fallback;
  }

  async function handlePreview(e: React.FormEvent) {
    e.preventDefault();
    if (isReadOnly) return;
    setError(null);
    setResult(null);
    setConfirming(false);
    const request = buildRequest();
    if (!request) return;
    setBusy(true);
    try {
      const { res, data } = await post('/api/properties/price-bulk/preview', request);
      if (!res.ok) {
        setPreview(null);
        setError(errorText(data, res.statusText));
        return;
      }
      setPreview({
        count: Number(data.count ?? 0),
        items: (data.items as PreviewItem[]) ?? [],
        token: String(data.preview_token ?? ''),
        request,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to preview');
    } finally {
      setBusy(false);
    }
  }

  async function handleApply() {
    if (!preview || isReadOnly) return;
    setError(null);
    setBusy(true);
    try {
      const { res, data } = await post('/api/properties/price-bulk/apply', {
        ...preview.request,
        preview_token: preview.token,
      });
      if (!res.ok) {
        setError(errorText(data, res.statusText));
        // A stale or rejected batch needs a fresh preview before another attempt.
        setPreview(null);
        setConfirming(false);
        return;
      }
      setResult({ updated_count: Number(data.updated_count ?? 0), batch_id: String(data.batch_id ?? '') });
      setPreview(null);
      setConfirming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to apply');
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <div className="flex items-center gap-4">
      <Button variant="ghost" size="icon" asChild>
        <Link href="/properties">
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </Button>
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{t('pricing_bulk_title')}</h1>
        <p className="text-sm text-muted-foreground mt-1">{t('pricing_bulk_description')}</p>
      </div>
    </div>
  );

  if (!authLoading && !isOffice) {
    return (
      <div className="space-y-6">
        {header}
        <p className="text-sm text-muted-foreground" data-testid="bulk-office-only">{t('pricing_bulk_officeOnly')}</p>
      </div>
    );
  }

  const fieldLabel = t(field === 'customer_price' ? 'pricing_customerPrice' : 'pricing_technicianPay');

  return (
    <div className="space-y-6">
      {header}

      <Card className="max-w-2xl">
        <CardHeader>
          <CardTitle>{t('pricing_bulk_filterTitle')}</CardTitle>
          <CardDescription>{t('pricing_bulk_filterDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handlePreview} className="space-y-4" data-testid="bulk-form">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="bulk_field">{t('pricing_bulk_field')}</Label>
                <select
                  id="bulk_field"
                  className={selectClass}
                  value={field}
                  onChange={(e) => edit(setField)(e.target.value as PriceField)}
                >
                  <option value="customer_price">{t('pricing_customerPrice')}</option>
                  <option value="technician_pay">{t('pricing_technicianPay')}</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="bulk_match">{t('pricing_bulk_match', { field: fieldLabel })}</Label>
                <Input
                  id="bulk_match"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="120.00"
                  value={matchUnset ? '' : matchText}
                  disabled={matchUnset}
                  onChange={(e) => edit(setMatchText)(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <Switch
                id="bulk_match_unset"
                checked={matchUnset}
                onCheckedChange={(checked) => {
                  edit(setMatchUnset)(checked);
                  if (checked && mode === 'add') setMode('set');
                }}
              />
              <Label htmlFor="bulk_match_unset">{t('pricing_bulk_matchUnset')}</Label>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="bulk_mode">{t('pricing_bulk_mode')}</Label>
                <select
                  id="bulk_mode"
                  className={selectClass}
                  value={mode}
                  onChange={(e) => edit(setMode)(e.target.value as BulkMode)}
                >
                  <option value="add" disabled={matchUnset}>{t('pricing_bulk_modeAdd')}</option>
                  <option value="set">{t('pricing_bulk_modeSet')}</option>
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="bulk_amount">{t('pricing_bulk_amount')}</Label>
                <Input
                  id="bulk_amount"
                  type="number"
                  step="0.01"
                  inputMode="decimal"
                  placeholder={mode === 'add' ? '0.50' : '125.00'}
                  value={amountText}
                  onChange={(e) => edit(setAmountText)(e.target.value)}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {mode === 'add' ? t('pricing_bulk_amountAddHelp') : t('pricing_bulk_amountSetHelp')}
            </p>

            <div className="flex items-center space-x-2">
              <Switch
                id="bulk_include_inactive"
                checked={includeInactive}
                onCheckedChange={(checked) => edit(setIncludeInactive)(checked)}
              />
              <Label htmlFor="bulk_include_inactive">{t('pricing_bulk_includeInactive')}</Label>
            </div>

            {error && (
              <p className="text-sm text-destructive" role="alert" data-testid="bulk-error">{error}</p>
            )}
            <Button type="submit" disabled={busy || isReadOnly}>
              {busy && !preview ? t('pricing_bulk_previewing') : t('pricing_bulk_preview')}
            </Button>
            {isReadOnly && <p className="text-xs text-muted-foreground">{t('pricing_bulk_readOnly')}</p>}
          </form>
        </CardContent>
      </Card>

      {result && (
        <Card className="max-w-2xl border-green-600/40" data-testid="bulk-result">
          <CardHeader>
            <CardTitle className="text-base">{t('pricing_bulk_appliedTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            <p>
              {t('pricing_bulk_applied', { count: result.updated_count })}{' '}
              <span className="sr-only" data-testid="bulk-updated-count">{result.updated_count}</span>
            </p>
            <p>
              <span className="text-muted-foreground">{t('pricing_batch')}:</span>{' '}
              <span className="font-mono" data-testid="bulk-batch-id">{result.batch_id}</span>
            </p>
          </CardContent>
        </Card>
      )}

      {preview && (
        <Card data-testid="bulk-preview">
          <CardHeader>
            <CardTitle className="text-base">{t('pricing_bulk_previewTitle')}</CardTitle>
            <CardDescription data-testid="bulk-preview-count">
              {t('pricing_bulk_previewCount', { count: preview.count })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {preview.count === 0 ? (
              <p className="text-sm text-muted-foreground">{t('pricing_bulk_noMatches')}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="py-2 pr-4 font-medium">{t('pricing_bulk_col_property')}</th>
                      <th className="py-2 pr-4 font-medium">{t('address')}</th>
                      <th className="py-2 pr-4 font-medium text-right">{t('pricing_bulk_col_current')}</th>
                      <th className="py-2 font-medium text-right">{t('pricing_bulk_col_next')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.items.map((item) => (
                      <tr key={item.id} className="border-b last:border-0" data-testid="bulk-preview-row">
                        <td className="py-2 pr-4">{item.customer_name}</td>
                        <td className="py-2 pr-4 text-muted-foreground">{item.address ?? '—'}</td>
                        <td className="py-2 pr-4 text-right">{formatUsd(item.current, t('pricing_notSet'))}</td>
                        <td className="py-2 text-right font-medium">{formatUsd(item.next, t('pricing_notSet'))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {preview.count > 0 && !confirming && (
              <Button
                type="button"
                disabled={busy || isReadOnly}
                onClick={() => setConfirming(true)}
                data-testid="bulk-apply"
              >
                {t('pricing_bulk_apply', { count: preview.count })}
              </Button>
            )}
            {preview.count > 0 && confirming && (
              <div className="space-y-2 rounded-md border border-destructive/40 p-3" data-testid="bulk-confirm">
                <p className="text-sm">{t('pricing_bulk_confirmText', { count: preview.count })}</p>
                <div className="flex gap-2">
                  <Button type="button" disabled={busy} onClick={handleApply} data-testid="bulk-confirm-apply">
                    {busy ? t('pricing_bulk_applying') : t('pricing_bulk_confirmApply')}
                  </Button>
                  <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirming(false)}>
                    {t('cancel')}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
