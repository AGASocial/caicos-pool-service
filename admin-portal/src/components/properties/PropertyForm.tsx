'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useRouter } from '@/i18n/navigation';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Link } from '@/i18n/navigation';
import { Switch } from '@/components/ui/switch';
import { useAuth } from '@/lib/auth';
import { isOfficeRole } from '@/lib/entitlements';
import { useIsReadOnly } from '@/lib/company-access-queries';
import { parseAmount, parseAmountInput, PRICE_FIELDS, type PriceField } from '@/lib/property-pricing';

const POOL_TYPES = ['residential', 'commercial', 'spa', 'other'] as const;
const POOL_SURFACES = ['plaster', 'pebble', 'tile', 'vinyl', 'fiberglass', 'other'] as const;

export type PropertyFormValues = {
  customer_name: string;
  address: string;
  customer_email: string;
  customer_phone: string;
  city: string;
  state: string;
  zip: string;
  gate_code: string;
  pool_type: string;
  pool_surface: string;
  equipment_notes: string;
  notes: string;
  is_active?: boolean;
  /** KAN-155: visited by more than one technician of the same company. */
  is_shared?: boolean;
  /** KAN-156: office only. Text so an empty input means "not set". */
  customer_price?: string;
  technician_pay?: string;
};

const emptyForm: PropertyFormValues = {
  customer_name: '',
  address: '',
  customer_email: '',
  customer_phone: '',
  city: '',
  state: '',
  zip: '',
  gate_code: '',
  pool_type: '',
  pool_surface: '',
  equipment_notes: '',
  notes: '',
  customer_price: '',
  technician_pay: '',
};

type PropertyFormProps = {
  /** When set, form is in edit mode: PUT to /api/properties/[id]. When undefined, POST to /api/properties. */
  propertyId?: string;
  /** Initial values (e.g. from GET /api/properties/[id]). Used when editing. */
  initialValues?: Partial<PropertyFormValues>;
  /** Card title. */
  title: string;
  /** Optional card description. */
  description?: string;
  /** Cancel link href. Defaults to /properties. */
  cancelHref?: string;
};

export function PropertyForm({
  propertyId,
  initialValues,
  title,
  description,
  cancelHref = '/properties',
}: PropertyFormProps) {
  const t = useTranslations();
  const router = useRouter();
  const { user } = useAuth();
  const isReadOnly = useIsReadOnly();
  // KAN-156: customer price / technician pay are office-only; the API enforces it too.
  const showPricing = isOfficeRole(user?.profile?.role);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<PropertyFormValues>(() => ({
    ...emptyForm,
    ...initialValues,
    customer_name: initialValues?.customer_name ?? '',
    address: initialValues?.address ?? '',
    customer_email: initialValues?.customer_email ?? '',
    customer_phone: initialValues?.customer_phone ?? '',
    city: initialValues?.city ?? '',
    state: initialValues?.state ?? '',
    zip: initialValues?.zip ?? '',
    gate_code: initialValues?.gate_code ?? '',
    pool_type: initialValues?.pool_type ?? '',
    pool_surface: initialValues?.pool_surface ?? '',
    equipment_notes: initialValues?.equipment_notes ?? '',
    notes: initialValues?.notes ?? '',
    is_active: initialValues?.is_active ?? true,
    is_shared: initialValues?.is_shared ?? false,
    customer_price: initialValues?.customer_price ?? '',
    technician_pay: initialValues?.technician_pay ?? '',
  }));

  function update(key: keyof PropertyFormValues, value: string | boolean) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!form.customer_name.trim() || !form.address.trim()) {
      setError(t('customerNameAndAddressRequired', { defaultValue: 'Customer name and address are required.' }));
      return;
    }
    // Only changed amounts are sent, so saving other fields never touches pricing (or its history).
    const pricing: Partial<Record<PriceField, number | null>> = {};
    if (showPricing && !isReadOnly) {
      for (const field of PRICE_FIELDS) {
        const text = form[field] ?? '';
        if (text.trim() === (initialValues?.[field] ?? '').trim()) continue;
        const parsed = parseAmount(parseAmountInput(text), field);
        if (!parsed.ok) {
          setError(t('pricing_invalidAmount'));
          return;
        }
        pricing[field] = parsed.value;
      }
    }
    setLoading(true);
    try {
      const url = propertyId ? `/api/properties/${propertyId}` : '/api/properties';
      const method = propertyId ? 'PUT' : 'POST';
      const body = {
        customer_name: form.customer_name.trim(),
        address: form.address.trim(),
        customer_email: form.customer_email.trim() || undefined,
        customer_phone: form.customer_phone.trim() || undefined,
        city: form.city.trim() || undefined,
        state: form.state.trim() || undefined,
        zip: form.zip.trim() || undefined,
        gate_code: form.gate_code.trim() || undefined,
        pool_type: form.pool_type || undefined,
        pool_surface: form.pool_surface || undefined,
        equipment_notes: form.equipment_notes.trim() || undefined,
        notes: form.notes.trim() || undefined,
        ...(propertyId ? { is_active: form.is_active !== false } : {}),
        is_shared: form.is_shared === true,
        ...pricing,
      };
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || res.statusText);
        setLoading(false);
        return;
      }
      router.push(cancelHref);
    } catch (e) {
      setError(e instanceof Error ? e.message : propertyId ? 'Failed to update' : 'Failed to create');
      setLoading(false);
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="customer_name">{t('customerName')}</Label>
              <Input
                id="customer_name"
                value={form.customer_name}
                onChange={(e) => update('customer_name', e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="customer_phone">{t('customerPhone')}</Label>
              <Input
                id="customer_phone"
                type="tel"
                value={form.customer_phone}
                onChange={(e) => update('customer_phone', e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="address">{t('address')}</Label>
            <Input
              id="address"
              value={form.address}
              onChange={(e) => update('address', e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="customer_email">{t('customerEmail')}</Label>
            <Input
              id="customer_email"
              type="email"
              value={form.customer_email}
              onChange={(e) => update('customer_email', e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="city">{t('city')}</Label>
              <Input id="city" value={form.city} onChange={(e) => update('city', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="state">{t('state')}</Label>
              <Input id="state" value={form.state} onChange={(e) => update('state', e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="zip">{t('zip')}</Label>
              <Input id="zip" value={form.zip} onChange={(e) => update('zip', e.target.value)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="gate_code">{t('gateCode')}</Label>
            <Input id="gate_code" value={form.gate_code} onChange={(e) => update('gate_code', e.target.value)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="pool_type">{t('poolType')}</Label>
              <select
                id="pool_type"
                value={form.pool_type}
                onChange={(e) => update('pool_type', e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                <option value="">—</option>
                {POOL_TYPES.map((v) => (
                  <option key={v} value={v}>{t(`poolType_${v}`) || v}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="pool_surface">{t('poolSurface')}</Label>
              <select
                id="pool_surface"
                value={form.pool_surface}
                onChange={(e) => update('pool_surface', e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm"
              >
                <option value="">—</option>
                {POOL_SURFACES.map((v) => (
                  <option key={v} value={v}>{t(`poolSurface_${v}`) || v}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="equipment_notes">{t('equipmentNotes')}</Label>
            <Input id="equipment_notes" value={form.equipment_notes} onChange={(e) => update('equipment_notes', e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="notes">{t('notes')}</Label>
            <textarea
              id="notes"
              className="flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
              value={form.notes}
              onChange={(e) => update('notes', e.target.value)}
            />
          </div>
          {showPricing && (
            <div className="grid gap-4 sm:grid-cols-2" data-testid="property-pricing-fields">
              {PRICE_FIELDS.map((field) => (
                <div key={field} className="space-y-2">
                  <Label htmlFor={field}>{t(field === 'customer_price' ? 'pricing_customerPrice' : 'pricing_technicianPay')}</Label>
                  <div className="relative">
                    <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
                    <Input
                      id={field}
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      className="pl-7"
                      placeholder="0.00"
                      value={form[field] ?? ''}
                      disabled={isReadOnly}
                      onChange={(e) => update(field, e.target.value)}
                    />
                  </div>
                </div>
              ))}
              <p className="text-xs text-muted-foreground sm:col-span-2">{t('pricing_amountHelp')}</p>
            </div>
          )}
          {propertyId != null && (
            <div className="flex items-center space-x-2">
              <Switch
                id="is_active"
                checked={form.is_active !== false}
                onCheckedChange={(checked) => update('is_active', checked)}
              />
              <Label htmlFor="is_active">{t('active', { defaultValue: 'Active' })}</Label>
            </div>
          )}
          <div className="flex items-start space-x-2">
            <Switch
              id="is_shared"
              checked={form.is_shared === true}
              onCheckedChange={(checked) => update('is_shared', checked)}
            />
            <div className="space-y-1">
              <Label htmlFor="is_shared">{t('isShared')}</Label>
              <p className="text-xs text-muted-foreground">{t('isSharedHelp')}</p>
            </div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" disabled={loading}>
              {loading ? t('loading', { defaultValue: 'Loading…' }) : t('save')}
            </Button>
            <Button type="button" variant="outline" asChild>
              <Link href={cancelHref}>{t('cancel')}</Link>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
