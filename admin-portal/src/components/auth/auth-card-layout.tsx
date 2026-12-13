"use client";

import { AuthHero } from "@/components/auth/auth-hero";
import { useTranslations } from "next-intl";

/** Same layout as the login page: hero on the left (background on mobile), form card on the right. */
export function AuthCardLayout({ children }: { children: React.ReactNode }) {
  const t = useTranslations();
  return (
    <div className="container relative min-h-screen flex-col items-center justify-center grid lg:max-w-none lg:grid-cols-2 lg:px-0">
      <AuthHero quote={t("loginQuote")} author="Cadenza" />
      <div className="relative lg:relative z-30 flex items-center justify-center min-h-screen lg:min-h-0 p-4 sm:p-6 lg:p-8">
        <div className="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[350px]">
          <div className="lg:bg-transparent bg-card/85 backdrop-blur-md rounded-xl lg:rounded-none p-6 sm:p-8 lg:p-0 shadow-xl lg:shadow-none border border-border lg:border-0">
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
