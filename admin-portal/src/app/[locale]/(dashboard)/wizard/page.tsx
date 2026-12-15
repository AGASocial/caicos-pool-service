'use client';

/**
 * KAN-281 guided setup wizard — 4 skippable steps. No new menu item.
 * Progress is derived from live data (no onboarding_progress migration).
 */

import { useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { useRouter } from '@/i18n/navigation';
import { toast } from 'sonner';
import type { SetupProgress, SetupStepId } from '@/lib/setup-progress';

const STEP_ORDER: SetupStepId[] = ['company', 'technicians', 'customer', 'route'];

const WEEKDAYS = [
  { value: 1, key: 'dow_monday' },
  { value: 2, key: 'dow_tuesday' },
  { value: 3, key: 'dow_wednesday' },
  { value: 4, key: 'dow_thursday' },
  { value: 5, key: 'dow_friday' },
  { value: 6, key: 'dow_saturday' },
  { value: 0, key: 'dow_sunday' },
] as const;

function WizardInner() {
  const t = useTranslations();
  const router = useRouter();
  const [step, setStep] = useState<SetupStepId>('company');
  const [progress, setProgress] = useState<SetupProgress | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Company
  const [companyName, setCompanyName] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');

  // Invite
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  // Property
  const [customerName, setCustomerName] = useState('');
  const [propertyAddress, setPropertyAddress] = useState('');
  const [propertyCity, setPropertyCity] = useState('');
  const [createdPropertyId, setCreatedPropertyId] = useState<string | null>(null);

  // Route
  const [routeName, setRouteName] = useState('Route 1');
  const [technicianId, setTechnicianId] = useState('');
  const [technicians, setTechnicians] = useState<Array<{ id: string; full_name: string | null }>>([]);
  const [dayOfWeek, setDayOfWeek] = useState(1);
  const [properties, setProperties] = useState<Array<{ id: string; customer_name: string }>>([]);
  const [selectedPropertyId, setSelectedPropertyId] = useState('');

  const refreshProgress = useCallback(async () => {
    const res = await fetch('/api/setup-progress', { credentials: 'include' });
    if (!res.ok) return null;
    const data = await res.json();
    const p = data.progress as SetupProgress;
    setProgress(p);
    return p;
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const [prog, companyRes] = await Promise.all([
          refreshProgress(),
          fetch('/api/companies/me', { credentials: 'include' }),
        ]);
        if (prog?.complete) {
          router.replace('/dashboard');
          return;
        }
        if (companyRes.ok) {
          const { company } = await companyRes.json();
          setCompanyName(company.name ?? '');
          setCompanyPhone(company.phone ?? '');
          setCompanyAddress(company.address ?? '');
        }
        if (prog?.firstIncomplete) setStep(prog.firstIncomplete);
      } finally {
        setLoading(false);
      }
    })();
  }, [refreshProgress, router]);

  useEffect(() => {
    if (step !== 'route') return;
    (async () => {
      const [teamRes, propsRes] = await Promise.all([
        fetch('/api/team', { credentials: 'include' }),
        fetch('/api/properties', { credentials: 'include' }),
      ]);
      if (teamRes.ok) {
        const data = await teamRes.json();
        const list = (Array.isArray(data) ? data : data.members ?? []) as Array<{
          id: string;
          full_name: string | null;
          role?: string;
        }>;
        const techs = list.filter((m) => m.role === 'technician');
        setTechnicians(techs);
        if (techs[0] && !technicianId) setTechnicianId(techs[0].id);
      }
      if (propsRes.ok) {
        const data = await propsRes.json();
        const list = (data.data ?? data.properties ?? []) as Array<{
          id: string;
          customer_name: string;
        }>;
        setProperties(list);
        const preferred = createdPropertyId || list[0]?.id || '';
        setSelectedPropertyId(preferred);
      }
    })();
  }, [step, createdPropertyId, technicianId]);

  const stepIndex = STEP_ORDER.indexOf(step);

  function goNext() {
    const next = STEP_ORDER[stepIndex + 1];
    if (next) setStep(next);
    else router.push('/dashboard');
  }

  function goBack() {
    const prev = STEP_ORDER[stepIndex - 1];
    if (prev) setStep(prev);
  }

  function handleSkip() {
    goNext();
  }

  async function saveCompany(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/companies/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: companyName,
          phone: companyPhone,
          address: companyAddress,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to save');
      }
      toast.success(t('setupCompanySaved'));
      await refreshProgress();
      goNext();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('billingError'));
    } finally {
      setSaving(false);
    }
  }

  async function createInvite(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/invite-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ role: 'technician', expires_in_days: 7 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.code === 'TECHNICIAN_LIMIT_REACHED'
            ? t('technicianLimitReached', { max: data.max ?? 3 })
            : data.error || 'Failed to create invite',
        );
      }
      setInviteCode(data.code);
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      setInviteLink(`${origin}/auth/register?invite=${data.code}`);
      toast.success(t('setupInviteCreated'));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('billingError'));
    } finally {
      setSaving(false);
    }
  }

  async function saveProperty(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim() || !propertyAddress.trim()) {
      toast.error(t('customerNameAndAddressRequired'));
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/properties', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          customer_name: customerName.trim(),
          address: propertyAddress.trim(),
          city: propertyCity.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to create property');
      setCreatedPropertyId(data.id);
      toast.success(t('setupPropertySaved'));
      await refreshProgress();
      goNext();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('billingError'));
    } finally {
      setSaving(false);
    }
  }

  async function saveRoute(e: React.FormEvent) {
    e.preventDefault();
    if (!technicianId || !selectedPropertyId) {
      toast.error(t('setupRouteNeedsTechAndProperty'));
      return;
    }
    setSaving(true);
    try {
      const routeRes = await fetch('/api/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name: routeName.trim() || 'Route 1', technician_id: technicianId }),
      });
      const routeData = await routeRes.json().catch(() => ({}));
      if (!routeRes.ok) throw new Error(routeData.error || 'Failed to create route');

      const stopRes = await fetch(`/api/routes/${routeData.id}/stops`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          property_id: selectedPropertyId,
          day_of_week: dayOfWeek,
          stop_order: 1,
        }),
      });
      const stopData = await stopRes.json().catch(() => ({}));
      if (!stopRes.ok) throw new Error(stopData.error || 'Failed to add stop');

      toast.success(t('setupRouteSaved'));
      await refreshProgress();
      router.push('/dashboard');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('billingError'));
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="container max-w-xl mx-auto py-12 px-4" data-testid="setup-wizard-loading">
        <p className="text-muted-foreground">{t('loading')}…</p>
      </div>
    );
  }

  const titleByStep: Record<SetupStepId, string> = {
    company: t('setupStepCompany'),
    technicians: t('setupStepTechnicians'),
    customer: t('setupStepCustomer'),
    route: t('setupStepRoute'),
  };

  return (
    <div className="container max-w-xl mx-auto py-8 px-4 space-y-6" data-testid="setup-wizard">
      <div className="flex items-start justify-between gap-4">
        <PageHeader
          title={t('setupWizardTitle')}
          description={`${t('setupStepOf', { current: stepIndex + 1, total: 4 })} — ${titleByStep[step]}`}
        />
        <Button
          type="button"
          variant="ghost"
          className="min-h-11 shrink-0"
          onClick={handleSkip}
          data-testid="setup-skip"
        >
          {t('setupSkip')}
        </Button>
      </div>

      {step === 'company' && (
        <form onSubmit={saveCompany} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="company-name">{t('companyName')}</Label>
            <Input
              id="company-name"
              name="companyName"
              autoComplete="organization"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="company-phone">{t('customerPhone')}</Label>
            <Input
              id="company-phone"
              name="phone"
              type="tel"
              autoComplete="tel"
              value={companyPhone}
              onChange={(e) => setCompanyPhone(e.target.value)}
              className="min-h-11"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="company-address">{t('address')}</Label>
            <Input
              id="company-address"
              name="address"
              autoComplete="street-address"
              value={companyAddress}
              onChange={(e) => setCompanyAddress(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <Button type="button" variant="outline" className="min-h-11" disabled>
              {t('back')}
            </Button>
            <Button type="submit" className="min-h-11 flex-1" disabled={saving}>
              {saving ? t('loading') : t('setupContinue')}
            </Button>
          </div>
        </form>
      )}

      {step === 'technicians' && (
        <form onSubmit={createInvite} className="space-y-4">
          <p className="text-sm text-muted-foreground">{t('setupInviteHint')}</p>
          {!inviteCode ? (
            <Button type="submit" className="min-h-11 w-full" disabled={saving}>
              {saving ? t('loading') : t('setupCreateInvite')}
            </Button>
          ) : (
            <div className="rounded-lg border p-4 space-y-2 text-sm">
              <p>
                <span className="font-medium">{t('inviteCode')}: </span>
                {inviteCode}
              </p>
              {inviteLink && (
                <p className="break-all text-muted-foreground">{inviteLink}</p>
              )}
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  if (inviteLink) navigator.clipboard.writeText(inviteLink);
                  toast.success(t('setupCopied'));
                }}
              >
                {t('setupCopyLink')}
              </Button>
            </div>
          )}
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={goBack}>
              {t('back')}
            </Button>
            <Button type="button" className="min-h-11 flex-1" onClick={goNext}>
              {t('setupContinue')}
            </Button>
          </div>
        </form>
      )}

      {step === 'customer' && (
        <form onSubmit={saveProperty} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="customer-name">{t('customerName')}</Label>
            <Input
              id="customer-name"
              name="customerName"
              autoComplete="name"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              className="min-h-11"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="property-address">{t('address')}</Label>
            <Input
              id="property-address"
              name="address"
              autoComplete="street-address"
              value={propertyAddress}
              onChange={(e) => setPropertyAddress(e.target.value)}
              className="min-h-11"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="property-city">{t('city')}</Label>
            <Input
              id="property-city"
              name="city"
              autoComplete="address-level2"
              value={propertyCity}
              onChange={(e) => setPropertyCity(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={goBack}>
              {t('back')}
            </Button>
            <Button type="submit" className="min-h-11 flex-1" disabled={saving}>
              {saving ? t('loading') : t('setupContinue')}
            </Button>
          </div>
        </form>
      )}

      {step === 'route' && (
        <form onSubmit={saveRoute} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="route-name">{t('routeName')}</Label>
            <Input
              id="route-name"
              name="routeName"
              value={routeName}
              onChange={(e) => setRouteName(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="route-tech">{t('technician')}</Label>
            <select
              id="route-tech"
              name="technicianId"
              className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={technicianId}
              onChange={(e) => setTechnicianId(e.target.value)}
              required
            >
              <option value="">{t('setupSelectTechnician')}</option>
              {technicians.map((tech) => (
                <option key={tech.id} value={tech.id}>
                  {tech.full_name || tech.id}
                </option>
              ))}
            </select>
            {technicians.length === 0 && (
              <p className="text-sm text-muted-foreground">{t('setupNoTechniciansYet')}</p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="route-property">{t('property')}</Label>
            <select
              id="route-property"
              name="propertyId"
              className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={selectedPropertyId}
              onChange={(e) => setSelectedPropertyId(e.target.value)}
              required
            >
              <option value="">{t('setupSelectProperty')}</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.customer_name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="route-day">{t('setupDayOfWeek')}</Label>
            <select
              id="route-day"
              name="dayOfWeek"
              className="min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
              value={dayOfWeek}
              onChange={(e) => setDayOfWeek(Number(e.target.value))}
            >
              {WEEKDAYS.map((d) => (
                <option key={d.value} value={d.value}>
                  {t(d.key)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
            <Button type="button" variant="outline" className="min-h-11" onClick={goBack}>
              {t('back')}
            </Button>
            <Button type="submit" className="min-h-11 flex-1" disabled={saving || !technicianId}>
              {saving ? t('loading') : t('setupGoDashboard')}
            </Button>
          </div>
        </form>
      )}

      {progress && (
        <p className="text-xs text-muted-foreground text-center">
          {progress.completedCount}/4 {t('setupWizardTitle').toLowerCase()}
        </p>
      )}
    </div>
  );
}

export default function WizardPage() {
  return (
    <ProtectedRoute>
      <WizardInner />
    </ProtectedRoute>
  );
}
