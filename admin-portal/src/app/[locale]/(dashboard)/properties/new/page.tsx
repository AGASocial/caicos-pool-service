'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { PropertyForm } from '@/components/properties/PropertyForm';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/ui/page-header';

export default function NewPropertyPage() {
  const t = useTranslations();

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <Button variant="ghost" size="icon" asChild>
          <Link href="/properties" aria-label={t('back')}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </Link>
        </Button>
        <PageHeader className="min-w-0 flex-1" title={t('createProperty')} description={t('propertiesDescription')} />
      </div>
      <PropertyForm
        title={t('createProperty')}
        description={t('propertiesCardDescription')}
      />
    </div>
  );
}
