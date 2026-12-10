/**
 * @jest-environment node
 *
 * KAN-278 — openspec/changes/kan-278-reset-password/specs/auth-email-callback/spec.md
 */
import { NextRequest } from 'next/server';
import { GET } from '../route';

jest.mock('@/lib/supabase-server', () => ({
  createRouteClient: jest.fn(),
}));

import { createRouteClient } from '@/lib/supabase-server';

const mockCreateRouteClient = createRouteClient as jest.Mock;

function get(query: string, cookie?: string) {
  return GET(
    new NextRequest(`https://admin.example.com/api/auth/callback?${query}`, {
      headers: cookie ? { cookie } : undefined,
    }),
  );
}

function location(res: Response) {
  return new URL(res.headers.get('location')!).pathname + new URL(res.headers.get('location')!).search;
}

describe('GET /api/auth/callback', () => {
  const verifyOtp = jest.fn();
  const exchangeCodeForSession = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    verifyOtp.mockResolvedValue({ error: null });
    exchangeCodeForSession.mockResolvedValue({ error: null });
    mockCreateRouteClient.mockResolvedValue({ auth: { verifyOtp, exchangeCodeForSession } });
  });

  it('sends a recovery token_hash to set-new-password', async () => {
    const res = await get('token_hash=abc&type=recovery&locale=en');
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'abc', type: 'recovery' });
    expect(location(res)).toBe('/en/auth/reset-password');
  });

  it('sends a signup token_hash to onboarding, signed in', async () => {
    const res = await get('token_hash=abc&type=signup&locale=es');
    expect(location(res)).toBe('/es/onboarding');
  });

  it('keeps OAuth codes going to the sanitized next path', async () => {
    const res = await get('code=xyz&next=%2Fen%2Fdashboard');
    expect(exchangeCodeForSession).toHaveBeenCalledWith('xyz');
    expect(location(res)).toBe('/en/dashboard');
  });

  it('blocks an open redirect in next', async () => {
    const res = await get('code=xyz&next=%2F%2Fevil.example&locale=en');
    expect(location(res)).toBe('/en');
  });

  it('uses the NEXT_LOCALE cookie when the link has no locale', async () => {
    const res = await get('token_hash=abc&type=recovery', 'NEXT_LOCALE=en');
    expect(location(res)).toBe('/en/auth/reset-password');
  });

  it('shows the expired state for a failed recovery verification', async () => {
    verifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid' } });
    const res = await get('token_hash=abc&type=recovery&locale=en');
    expect(location(res)).toBe('/en/auth/reset-password?error=link_expired');
  });

  it('sends a failed signup verification to login with link_expired', async () => {
    verifyOtp.mockResolvedValue({ error: { message: 'Token has expired or is invalid' } });
    const res = await get('token_hash=abc&type=signup&locale=es');
    expect(location(res)).toBe('/es/auth/login?error=link_expired');
  });

  it('treats a Supabase error in the query as expired', async () => {
    const res = await get('error=access_denied&error_code=otp_expired&type=recovery&locale=es');
    expect(verifyOtp).not.toHaveBeenCalled();
    expect(location(res)).toBe('/es/auth/reset-password?error=link_expired');
  });

  it('never logs the token hash', async () => {
    verifyOtp.mockResolvedValue({ error: { message: 'bad token SECRET_HASH' } });
    await get('token_hash=SECRET_HASH&type=recovery&locale=en');
    const logged = JSON.stringify((console.error as jest.Mock).mock.calls);
    expect(logged).not.toContain('SECRET_HASH');
  });

  it('goes to login when there is nothing to verify', async () => {
    const res = await get('locale=en');
    expect(location(res)).toBe('/en/auth/login?error=missing_code');
  });
});
