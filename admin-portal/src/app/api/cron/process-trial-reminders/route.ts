import { NextRequest, NextResponse } from 'next/server';
import { getBillingService } from '@/lib/billing/server';
import { trialEmailsEnabled } from '@/lib/billing/trial';
import { logError } from '@/lib/observability/log-error';

/**
 * GET /api/cron/process-trial-reminders
 * Secured with Authorization: Bearer <CRON_SECRET>.
 *
 * Sends day-23 / day-28 trial reminder emails when BILLING_TRIAL_EMAILS_ENABLED=true.
 */
export async function GET(request: NextRequest) {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!trialEmailsEnabled()) {
    return NextResponse.json({ skipped: true, reason: 'flag_off' });
  }

  try {
    const billingService = await getBillingService();
    const result = await billingService.processTrialReminders();
    return NextResponse.json({ ok: true, ...result });
  } catch (error) {
    logError('process-trial-reminders failed:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Trial reminder processing failed',
      },
      { status: 500 },
    );
  }
}
