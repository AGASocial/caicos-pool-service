'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { Plus, Building2, ChevronRight, DollarSign, Download, Upload } from 'lucide-react';
import { NoAssignedRoute } from '@/components/NoAssignedRoute';
import { hasEntitlement, isOfficeRole } from '@/lib/entitlements';
import { formatUsd } from '@/lib/property-pricing';
import { useAuth } from '@/lib/auth';
import { useIsReadOnly } from '@/lib/company-access-queries';
import { PageHeader } from '@/components/ui/page-header';

type Property = {
  id: string;
  customer_name: string;
  address?: string;
  city?: string;
  is_active?: boolean;
  created_at?: string;
  customer_price?: number | string | null;
  technician_pay?: number | string | null;
};

export default function PropertiesClient({
  properties,
  noAssignedRoute = false,
}: {
  properties: Property[];
  noAssignedRoute?: boolean;
}) {
  const t = useTranslations();
  const { user } = useAuth();
  const isReadOnly = useIsReadOnly();
  const canCreateProperty = hasEntitlement(user?.profile?.role, 'property', 'create') && !isReadOnly;
  // KAN-156: amounts and the bulk editor are office-only; bulk writes are blocked when read-only.
  const isOffice = isOfficeRole(user?.profile?.role);
  const canBulkPrice = isOffice && !isReadOnly;
  const canExport = isOffice;
  const canImport = isOffice && !isReadOnly;

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  async function handleExport() {
    if (!canExport || exporting) return;
    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch('/api/properties/export?format=xlsx');
      if (!res.ok) {
        setExportError(t('propertyExport_error'));
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const disposition = res.headers.get('Content-Disposition') ?? '';
      const match = /filename="([^"]+)"/.exec(disposition);
      a.download = match?.[1] ?? 'properties.xlsx';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(t('propertyExport_error'));
    } finally {
      setExporting(false);
    }
  }

  if (noAssignedRoute) {
    return (
      <div className="space-y-6">
        <PageHeader title={t('properties')} description={t('propertiesDescription')} />
        <NoAssignedRoute />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t('properties')}
        description={t('propertiesDescription')}
        actions={
          canExport || canImport || canBulkPrice || canCreateProperty ? (
            <div className="flex flex-wrap gap-2">
              {canExport && (
                <Button
                  type="button"
                  variant="outline"
                  className="w-fit shrink-0 min-h-11"
                  disabled={exporting}
                  onClick={handleExport}
                  data-testid="properties-export-link"
                >
                  <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                  {exporting ? t('propertyExport_downloading') : t('propertyExport_button')}
                </Button>
              )}
              {canImport && (
                <Button asChild variant="outline" className="w-fit shrink-0 min-h-11">
                  <Link href="/properties/import" data-testid="properties-import-link">
                    <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t('propertyImport_button')}
                  </Link>
                </Button>
              )}
              {canBulkPrice && (
                <Button asChild variant="outline" className="w-fit shrink-0 min-h-11">
                  <Link href="/properties/price-bulk" data-testid="bulk-price-link">
                    <DollarSign className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t('pricing_bulkButton')}
                  </Link>
                </Button>
              )}
              {canCreateProperty && (
                <Button asChild className="w-fit shrink-0 min-h-11">
                  <Link href="/properties/new">
                    <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
                    {t('createProperty')}
                  </Link>
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {exportError && (
        <p className="text-sm text-destructive" role="alert" data-testid="properties-export-error">
          {exportError}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('properties')}</CardTitle>
          <CardDescription>{t('propertiesCardDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          {properties.length === 0 && (
            <p className="text-sm text-muted-foreground">{t('noPropertiesYet')}</p>
          )}
          {properties.length > 0 && (
            <>
            {isOffice && (
              <div className="hidden sm:flex items-center gap-3 px-1 pb-2 text-xs font-medium text-muted-foreground">
                <span className="w-5 shrink-0" />
                <span className="flex-1">{t('customerName')}</span>
                <span className="w-28 text-right">{t('pricing_customerPrice')}</span>
                <span className="w-28 text-right">{t('pricing_technicianPay')}</span>
                <span className="w-4 shrink-0" />
              </div>
            )}
            <ul className="divide-y divide-border">
              {properties.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/properties/${p.id}`}
                    className="flex items-center gap-3 py-3 px-1 rounded-lg hover:bg-muted/50 transition-colors"
                  >
                    <Building2 className="h-5 w-5 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="font-medium">{p.customer_name}</span>
                      {p.address && (
                        <p className="text-sm text-muted-foreground truncate">{p.address}</p>
                      )}
                    </div>
                    {isOffice && (
                      <>
                        <span className="hidden sm:block w-28 text-right text-sm" data-testid="list-customer-price">
                          {formatUsd(p.customer_price, t('pricing_notSet'))}
                        </span>
                        <span className="hidden sm:block w-28 text-right text-sm" data-testid="list-technician-pay">
                          {formatUsd(p.technician_pay, t('pricing_notSet'))}
                        </span>
                      </>
                    )}
                    <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
