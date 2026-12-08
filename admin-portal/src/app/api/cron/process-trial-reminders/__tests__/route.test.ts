/**
 * @jest-environment node
 */
import { GET } from '../route';
import { NextRequest } from 'next/server';
import { getBillingService } from '@/lib/billing/server';

jest.mock('@/lib/billing/server', () => ({
  getBillingService: jest.fn(),
}));

const mockGetBillingService = getBillingService as jest.MockedFunction<typeof getBillingService>;

describe('GET /api/cron/process-trial-reminders', () => {
  const prevSecret = process.env.CRON_SECRET;
  const prevFlag = process.env.BILLING_TRIAL_EMAILS_ENABLED;

  afterEach(() => {
    process.env.CRON_SECRET = prevSecret;
    process.env.BILLING_TRIAL_EMAILS_ENABLED = prevFlag;
    jest.clearAllMocks();
  });

  it('returns 401 without secret', async () => {
    process.env.CRON_SECRET = 'secret';
    const req = new NextRequest('http://localhost/api/cron/process-trial-reminders');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('skips when flag is off', async () => {
    process.env.CRON_SECRET = 'secret';
    delete process.env.BILLING_TRIAL_EMAILS_ENABLED;
    const req = new NextRequest('http://localhost/api/cron/process-trial-reminders', {
      headers: { authorization: 'Bearer secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ skipped: true, reason: 'flag_off' });
    expect(mockGetBillingService).not.toHaveBeenCalled();
  });

  it('runs processTrialReminders when flag on', async () => {
    process.env.CRON_SECRET = 'secret';
    process.env.BILLING_TRIAL_EMAILS_ENABLED = 'true';
    const processTrialReminders = jest.fn().mockResolvedValue({
      processed: 2,
      skipped: 1,
      errors: [],
    });
    mockGetBillingService.mockResolvedValue({ processTrialReminders } as never);

    const req = new NextRequest('http://localhost/api/cron/process-trial-reminders', {
      headers: { authorization: 'Bearer secret' },
    });
    const res = await GET(req);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.processed).toBe(2);
    expect(processTrialReminders).toHaveBeenCalled();
  });
});
