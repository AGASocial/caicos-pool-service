'use client';

/**
 * KAN-292: Connected OAuth apps (ChatGPT / Claude) — revoke from Settings sub-nav.
 */
import { useCallback, useEffect, useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { listGrants, revokeGrant, type OAuthGrant } from '@/lib/mcp/oauth-api';
import { Button } from '@/components/ui/button';

async function sessionAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

function grantClientId(grant: OAuthGrant): string {
  return grant.client?.id || grant.client_id || '';
}

function grantClientName(grant: OAuthGrant): string {
  return grant.client?.name?.trim() || grant.client_name?.trim() || grantClientId(grant);
}

export default function ConnectedAppsSettingsPage() {
  const t = useTranslations('settings');
  const [grants, setGrants] = useState<OAuthGrant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await sessionAccessToken();
      if (!token) {
        setError(t('connectedAppsLoadError'));
        setGrants([]);
        return;
      }
      const { data, error: listError } = await listGrants(token);
      if (listError) {
        setError(listError.message || t('connectedAppsLoadError'));
        setGrants([]);
      } else {
        setGrants(data ?? []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('connectedAppsLoadError'));
      setGrants([]);
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const onRevoke = (clientId: string) => {
    setRevokingId(clientId);
    startTransition(async () => {
      try {
        const token = await sessionAccessToken();
        if (!token) {
          setError(t('connectedAppsRevokeError'));
          return;
        }
        const { error: revokeError } = await revokeGrant(token, clientId);
        if (revokeError) {
          setError(revokeError.message || t('connectedAppsRevokeError'));
        } else {
          setGrants((prev) => prev.filter((g) => grantClientId(g) !== clientId));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : t('connectedAppsRevokeError'));
      } finally {
        setRevokingId(null);
      }
    });
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">{t('connectedApps')}</h3>
        <p className="text-sm text-muted-foreground">{t('connectedAppsDescription')}</p>
      </div>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground" aria-busy="true">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t('connectedAppsLoading')}
        </div>
      ) : grants.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('connectedAppsEmpty')}</p>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {grants.map((grant) => {
            const clientId = grantClientId(grant);
            const name = grantClientName(grant);
            const connectedOnRaw = grant.granted_at || grant.created_at;
            const connectedOn = connectedOnRaw
              ? new Date(connectedOnRaw).toLocaleDateString()
              : null;
            const busy = pending && revokingId === clientId;
            return (
              <li
                key={clientId}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{name}</p>
                  {connectedOn ? (
                    <p className="text-sm text-muted-foreground">
                      {t('connectedAppsConnectedOn', { date: connectedOn })}
                    </p>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy || !clientId}
                  onClick={() => onRevoke(clientId)}
                >
                  {busy ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : null}
                  {t('connectedAppsRevoke')}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
