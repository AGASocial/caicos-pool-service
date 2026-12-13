"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { supabase } from "@/lib/supabase";
import {
  destinationForType,
  expiredDestinationForType,
  parseAuthFragment,
  resolveAuthLocale,
} from "@/lib/auth-callback";

/**
 * Client side of the shared auth callback (KAN-278).
 * - Fragment `#access_token…` (implicit flow): set the session here, clear the hash, route by type.
 * - Fragment `#error…`: route to the expired-link state.
 * - Query (`code`, `token_hash`): forward to `/api/auth/callback`, which verifies on the server.
 * Tokens are never logged.
 */
export default function AuthCallbackPage() {
  const searchParams = useSearchParams();
  const pageLocale = useLocale();
  const t = useTranslations();
  const handled = useRef(false);

  useEffect(() => {
    if (handled.current) return;
    handled.current = true;

    const hash = window.location.hash;
    const fragment = parseAuthFragment(hash);
    const type = fragment.type ?? searchParams.get("type");
    const locale = resolveAuthLocale(searchParams.get("locale"), pageLocale);

    // Drop tokens from the address bar before anything else runs.
    if (hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }

    if (fragment.error || fragment.errorCode) {
      window.location.replace(expiredDestinationForType(type, locale));
      return;
    }

    if (fragment.accessToken && fragment.refreshToken) {
      supabase.auth
        .setSession({ access_token: fragment.accessToken, refresh_token: fragment.refreshToken })
        .then(({ error }) => {
          if (error) {
            window.location.replace(expiredDestinationForType(type, locale));
            return;
          }
          window.dispatchEvent(new Event("auth-changed"));
          window.location.replace(destinationForType(type, locale, searchParams.get("next")));
        });
      return;
    }

    const query = new URLSearchParams(searchParams.toString());
    if (!query.get("locale")) query.set("locale", locale);
    window.location.replace(`/api/auth/callback?${query.toString()}`);
  }, [searchParams, pageLocale]);

  return (
    <div className="flex min-h-screen items-center justify-center" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-muted-foreground">
        <div
          className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent"
          aria-hidden="true"
        />
        <span>{t("authCallbackLoading")}</span>
      </div>
    </div>
  );
}
