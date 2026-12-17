'use client';

/**
 * KAN-292: OAuth consent UI for ChatGPT / Claude MCP clients.
 * Supabase Auth redirects here with ?authorization_id=…
 */
import { useCallback, useEffect, useState, useTransition } from 'react';
import { useSearchParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  approveAuthorization,
  denyAuthorization,
  getAuthorizationDetails,
  type OAuthAuthorizationDetails,
} from '@/lib/mcp/oauth-api';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';

async function sessionAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export default function ConsentPageInner() {
  const t = useTranslations('oauthConsent');
  const locale = useLocale();
  const searchParams = useSearchParams();
  const authorizationId = searchParams.get('authorization_id');
  const [details, setDetails] = useState<OAuthAuthorizationDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, startTransition] = useTransition();

  const load = useCallback(async () => {
    if (!authorizationId) {
      setError(t('missingAuthorization'));
      setLoading(false);
      return;
    }

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      const redirect = encodeURIComponent(
        `/${locale}/oauth/consent?authorization_id=${authorizationId}`,
      );
      window.location.href = `/${locale}/auth/login?redirectedFrom=${redirect}`;
      return;
    }

    const token = await sessionAccessToken();
    if (!token) {
      setError(t('loadError'));
      setLoading(false);
      return;
    }

    try {
      const { data, error: detailsError } = await getAuthorizationDetails(token, authorizationId);
      if (detailsError) {
        setError(detailsError.message || t('loadError'));
        setDetails(null);
      } else if (data?.redirect_url && !data.authorization_id) {
        window.location.href = data.redirect_url;
        return;
      } else {
        setDetails(data);
        setError(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('loadError'));
    } finally {
      setLoading(false);
    }
  }, [authorizationId, locale, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const clientName = details?.client?.name || t('unknownClient');
  const clientUri = details?.client?.uri || details?.redirect_uri || null;
  const scopes =
    typeof details?.scope === 'string' ? details.scope.split(/\s+/).filter(Boolean) : [];

  const onApprove = () => {
    if (!authorizationId) return;
    startTransition(async () => {
      const token = await sessionAccessToken();
      if (!token) {
        setError(t('approveError'));
        return;
      }
      const { data, error: approveError } = await approveAuthorization(token, authorizationId);
      if (approveError) {
        setError(approveError.message || t('approveError'));
        return;
      }
      if (data?.redirect_url) {
        window.location.href = data.redirect_url;
        return;
      }
      setError(t('approveError'));
    });
  };

  const onDeny = () => {
    if (!authorizationId) return;
    startTransition(async () => {
      const token = await sessionAccessToken();
      if (!token) {
        setError(t('denyError'));
        return;
      }
      const { data, error: denyError } = await denyAuthorization(token, authorizationId);
      if (denyError) {
        setError(denyError.message || t('denyError'));
        return;
      }
      if (data?.redirect_url) {
        window.location.href = data.redirect_url;
        return;
      }
      setError(t('denyError'));
    });
  };

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-100 text-slate-900">
      <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-10 sm:px-6">
        <p className="text-sm font-semibold tracking-wide text-slate-500">Cadenza</p>
        <h1 className="mt-2 text-pretty text-3xl font-semibold tracking-tight text-slate-900">
          {t('title')}
        </h1>
        <p className="mt-3 text-base leading-relaxed text-slate-600">{t('subtitle')}</p>

        <section
          className="mt-8 space-y-6 rounded-2xl border border-slate-200/80 bg-white/90 p-6 shadow-sm"
          aria-busy={loading || pending}
          aria-live="polite"
        >
          {loading ? (
            <div className="flex items-center gap-3 text-slate-600">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
              <span>{t('loading')}</span>
            </div>
          ) : error ? (
            <div className="space-y-4">
              <p className="text-sm text-red-700" role="alert">
                {error}
              </p>
              <Button type="button" variant="outline" onClick={() => void load()}>
                {t('retry')}
              </Button>
            </div>
          ) : (
            <>
              <div>
                <p className="text-lg font-medium text-slate-900">
                  {t('clientRequests', { client: clientName })}
                </p>
                {clientUri ? (
                  <p className="mt-1 break-all text-sm text-slate-500">{clientUri}</p>
                ) : null}
              </div>

              <div>
                <h2 className="text-sm font-semibold text-slate-800">{t('scopesHeading')}</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600">
                  <li>{t('scopeRead')}</li>
                  <li>{t('scopeCustomers')}</li>
                  <li>{t('scopePayroll')}</li>
                  {scopes.map((scope) => (
                    <li key={scope}>
                      <code className="text-xs">{scope}</code>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onDeny}
                  disabled={pending}
                  className="min-h-11"
                >
                  {t('deny')}
                </Button>
                <Button type="button" onClick={onApprove} disabled={pending} className="min-h-11">
                  {pending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  {t('approve')}
                </Button>
              </div>
            </>
          )}
        </section>

        <p className="mt-6 text-center text-sm text-slate-500">
          <Link href="/settings/connected-apps" className="underline underline-offset-4">
            {t('manageLater')}
          </Link>
        </p>
      </div>
    </main>
  );
}
