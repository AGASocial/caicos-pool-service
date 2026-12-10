"use client";
import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from 'next-intl';
import { AuthForm } from "@/components/auth/auth-form"
import { AuthHero } from "@/components/auth/auth-hero"
import { fragmentNeedsCallback } from "@/lib/auth-callback";

/** KAN-278: success banner after a password reset, or the expired-confirmation message. */
function LoginBanner() {
  const t = useTranslations();
  const searchParams = useSearchParams();
  const success = searchParams.get("reset") === "success";
  const expired = searchParams.get("error") === "link_expired";
  if (!success && !expired) return null;
  return (
    <div
      role={expired ? "alert" : "status"}
      data-testid="login-banner"
      className={
        success
          ? "mx-4 rounded-md border border-emerald-600/30 bg-emerald-600/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300"
          : "mx-4 rounded-md border border-destructive/30 bg-destructive/15 px-4 py-3 text-sm text-destructive"
      }
    >
      {success ? t("passwordUpdatedSignIn") : t("confirmLinkExpired")}
    </div>
  );
}

export default function LoginPage() {
  const t = useTranslations();
  const locale = useLocale();

  useEffect(() => {
    // KAN-278 safety net: an email link that fell back to the Site URL arrives here
    // with the session (or an error) in the fragment. Hand it to the shared callback.
    if (fragmentNeedsCallback(window.location.hash)) {
      window.location.replace(`/${locale}/auth/callback${window.location.hash}`);
    }
  }, [locale]);

  return (
    <div className="container relative min-h-screen flex-col items-center justify-center grid lg:max-w-none lg:grid-cols-2 lg:px-0">
      {/* Full screen background on mobile, left half on desktop */}
      <AuthHero quote={t('loginQuote')} author="Cadenza" />

      {/* Form overlay on mobile, right half on desktop */}
      <div className="relative lg:relative z-30 flex items-center justify-center min-h-screen lg:min-h-0 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[350px]">
          {/* Mobile: Card with backdrop blur for better readability */}
          <div className="lg:bg-transparent bg-card/85 backdrop-blur-md rounded-xl lg:rounded-none p-6 sm:p-8 lg:p-0 shadow-xl lg:shadow-none border border-border lg:border-0">
            <Suspense fallback={null}>
              <LoginBanner />
            </Suspense>
            <AuthForm type="login" />
          </div>
        </div>
      </div>
    </div>
  )
}
