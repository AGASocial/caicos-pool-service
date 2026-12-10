/**
 * @jest-environment node
 *
 * KAN-278 — openspec/changes/kan-278-reset-password/specs/password-recovery/spec.md
 * Requirements: Request a reset link, Neutral confirmation.
 */
import { NextRequest } from 'next/server';
import { POST } from '../route';

jest.mock('@/lib/supabase-server', () => ({
  createRouteClient: jest.fn(),
}));
jest.mock('@/lib/rate-limit', () => ({
  checkRateLimit: jest.fn().mockReturnValue({ allowed: true, retryAfterSec: 0 }),
  rateLimitResponse: jest.fn(
    (retryAfterSec: number) =>
      new Response(JSON.stringify({ error: 'Too many requests' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': String(retryAfterSec) },
      }),
  ),
  RATE_LIMITS: { auth: { limit: 20, windowMs: 60_000 } },
}));

import { createRouteClient } from '@/lib/supabase-server';
import { checkRateLimit } from '@/lib/rate-limit';

const mockCreateRouteClient = createRouteClient as jest.Mock;
const mockCheckRateLimit = checkRateLimit as jest.Mock;

function makeRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/auth/forgot-password', {
    method: 'POST',
    body: typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', origin: 'https://admin.example.com' },
  });
}

describe('POST /api/auth/forgot-password', () => {
  const mockReset = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockCheckRateLimit.mockReturnValue({ allowed: true, retryAfterSec: 0 });
    mockReset.mockResolvedValue({ data: {}, error: null });
    mockCreateRouteClient.mockResolvedValue({ auth: { resetPasswordForEmail: mockReset } });
  });

  it('requests a recovery email that returns to the locale callback', async () => {
    const res = await POST(makeRequest({ email: 'owner@example.com', locale: 'en' }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(mockReset).toHaveBeenCalledWith('owner@example.com', {
      redirectTo: 'https://admin.example.com/en/auth/callback?type=recovery&locale=en',
    });
  });

  it('defaults the locale to es', async () => {
    await POST(makeRequest({ email: 'owner@example.com', locale: 'fr' }));
    expect(mockReset.mock.calls[0][1].redirectTo).toContain('/es/auth/callback?type=recovery&locale=es');
  });

  it('answers the same for an unknown email', async () => {
    mockReset.mockResolvedValue({ data: null, error: { code: 'user_not_found', status: 400 } });
    const res = await POST(makeRequest({ email: 'nobody@example.com', locale: 'en' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('answers the same when Supabase rate-limits the address', async () => {
    mockReset.mockResolvedValue({ data: null, error: { code: 'over_email_send_rate_limit', status: 429 } });
    const res = await POST(makeRequest({ email: 'owner@example.com', locale: 'en' }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('answers the same when Supabase throws', async () => {
    mockReset.mockRejectedValue(new Error('network'));
    const res = await POST(makeRequest({ email: 'owner@example.com' }));
    expect(res.status).toBe(200);
  });

  it('rejects an invalid email with 400 and sends nothing', async () => {
    const res = await POST(makeRequest({ email: 'not-an-email' }));
    expect(res.status).toBe(400);
    expect(mockReset).not.toHaveBeenCalled();
  });

  it('rejects a malformed body with 400', async () => {
    const res = await POST(makeRequest('{oops'));
    expect(res.status).toBe(400);
  });

  it('returns 429 when the IP limit is exceeded', async () => {
    mockCheckRateLimit.mockReturnValue({ allowed: false, retryAfterSec: 30 });
    const res = await POST(makeRequest({ email: 'owner@example.com' }));
    expect(res.status).toBe(429);
    expect(mockReset).not.toHaveBeenCalled();
  });
});
