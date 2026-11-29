'use client';

import { useTranslations } from 'next-intl';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { Plus, Building2, ChevronRight, DollarSign } from 'lucide-react';
import { NoAssignedRoute } from '@/components/NoAssignedRoute';
import { hasEntitlement, isOfficeRole } from '@/lib/entitlements';
import { formatUsd } from '@/lib/property-pricing';
import { useAuth } from '@/lib/auth';
import { useIsReadOnly } from '@/lib/company-access-queries';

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

  if (noAssignedRoute) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{t('properties')}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t('propertiesDescription')}</p>
        </div>
        <NoAssignedRoute />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">{t('properties')}</h1>
          <p className="text-sm text-muted-foreground mt-1">{t('propertiesDescription')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canBulkPrice && (
            <Button asChild variant="outline" className="w-fit shrink-0">
              <Link href="/properties/price-bulk" data-testid="bulk-price-link">
                <DollarSign className="mr-2 h-4 w-4" />
                {t('pricing_bulkButton')}
              </Link>
            </Button>
          )}
          {canCreateProperty && (
            <Button asChild className="w-fit shrink-0">
              <Link href="/properties/new">
                <Plus className="mr-2 h-4 w-4" />
                {t('createProperty')}
              </Link>
            </Button>
          )}
        </div>
      </div>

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
