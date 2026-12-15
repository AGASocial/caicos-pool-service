'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import type { SetupProgress, SetupStepId } from '@/lib/setup-progress';

const STEP_KEYS: Record<SetupStepId, string> = {
  company: 'setupStepCompany',
  technicians: 'setupStepTechnicians',
  customer: 'setupStepCustomer',
  route: 'setupStepRoute',
};

export function SetupProgressCard() {
  const t = useTranslations();
  const [progress, setProgress] = useState<SetupProgress | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/setup-progress', { credentials: 'include' });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setProgress(data.progress as SetupProgress);
      } catch {
        // non-blocking card
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!progress?.showDashboardCard) return null;

  const steps: SetupStepId[] = ['company', 'technicians', 'customer', 'route'];

  return (
    <Card data-testid="setup-progress-card" className="border-primary/30 bg-primary/5">
      <CardHeader className="pb-2">
        <CardTitle className="text-base sm:text-lg text-balance">
          {t('setupWizardTitle')} · {progress.completedCount}/4
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="grid gap-2 sm:grid-cols-2 text-sm">
          {steps.map((id) => {
            const done = progress[id];
            return (
              <li key={id} className="flex items-center gap-2 min-w-0">
                <span aria-hidden className={done ? 'text-green-700' : 'text-muted-foreground'}>
                  {done ? '☑' : '☐'}
                </span>
                <span className="truncate">{t(STEP_KEYS[id])}</span>
              </li>
            );
          })}
        </ul>
        <Button asChild className="min-h-11 w-full sm:w-auto">
          <Link href="/wizard">{t('setupCardCta')}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
