/**
 * KAN-278 — openspec/changes/kan-278-reset-password/specs/auth-email-callback/spec.md
 */
import {
  destinationForType,
  expiredDestinationForType,
  fragmentNeedsCallback,
  parseAuthFragment,
  recoveryRedirectTo,
  resolveAuthLocale,
  sanitizeNextPath,
} from '../auth-callback';

describe('parseAuthFragment', () => {
  it('reads implicit-flow tokens and type', () => {
    const f = parseAuthFragment('#access_token=AT&refresh_token=RT&type=recovery&expires_in=3600');
    expect(f).toMatchObject({ accessToken: 'AT', refreshToken: 'RT', type: 'recovery', error: null });
  });

  it('reads Supabase errors', () => {
    const f = parseAuthFragment('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid');
    expect(f.error).toBe('access_denied');
    expect(f.errorCode).toBe('otp_expired');
    expect(f.accessToken).toBeNull();
  });

  it('accepts a hash without the leading #', () => {
    expect(parseAuthFragment('type=signup&access_token=x').type).toBe('signup');
  });
});

describe('fragmentNeedsCallback', () => {
  it('is true for tokens or errors, false otherwise', () => {
    expect(fragmentNeedsCallback('#access_token=x&type=signup')).toBe(true);
    expect(fragmentNeedsCallback('#error=access_denied')).toBe(true);
    expect(fragmentNeedsCallback('')).toBe(false);
    expect(fragmentNeedsCallback('#section-2')).toBe(false);
  });
});

describe('resolveAuthLocale', () => {
  it('prefers the link, then the cookie, then es', () => {
    expect(resolveAuthLocale('en', 'es')).toBe('en');
    expect(resolveAuthLocale('xx', 'en')).toBe('en');
    expect(resolveAuthLocale(null, null)).toBe('es');
    expect(resolveAuthLocale('xx', 'zz')).toBe('es');
  });
});

describe('sanitizeNextPath', () => {
  it('keeps same-site paths', () => {
    expect(sanitizeNextPath('/en/dashboard', 'en')).toBe('/en/dashboard');
  });

  it.each(['//evil.example', '/\\evil.example', 'https://evil.example', '', null])(
    'rejects %p',
    (value) => {
      expect(sanitizeNextPath(value as string | null, 'es')).toBe('/es');
    },
  );
});

describe('destinationForType', () => {
  it('routes recovery to set-new-password', () => {
    expect(destinationForType('recovery', 'en')).toBe('/en/auth/reset-password');
  });

  it.each(['signup', 'email', 'magiclink', 'invite'])('routes %s to onboarding', (type) => {
    expect(destinationForType(type, 'es')).toBe('/es/onboarding');
  });

  it('falls back to the sanitized next path for OAuth codes', () => {
    expect(destinationForType(null, 'en', '/en/dashboard')).toBe('/en/dashboard');
    expect(destinationForType(null, 'en', '//evil.example')).toBe('/en');
  });
});

describe('expiredDestinationForType', () => {
  it('sends recovery to the expired card and signup to login', () => {
    expect(expiredDestinationForType('recovery', 'en')).toBe('/en/auth/reset-password?error=link_expired');
    expect(expiredDestinationForType('signup', 'es')).toBe('/es/auth/login?error=link_expired');
    expect(expiredDestinationForType(null, 'es')).toBe('/es/auth/login?error=link_expired');
  });
});

describe('recoveryRedirectTo', () => {
  it('points to the locale callback with type and locale', () => {
    expect(recoveryRedirectTo('https://admin.example.com', 'es')).toBe(
      'https://admin.example.com/es/auth/callback?type=recovery&locale=es',
    );
  });
});
