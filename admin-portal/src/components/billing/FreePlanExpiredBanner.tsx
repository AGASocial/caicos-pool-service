"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useCompanyAccess } from "@/lib/company-access-queries";

export function FreePlanExpiredBanner() {
  const t = useTranslations();
  const { data } = useCompanyAccess();

  if (data?.accessMode !== "read_only" || data?.code !== "FREE_PLAN_EXPIRED") {
    return null;
  }

  return (
    <div
      role="alert"
      data-testid="free-plan-expired-banner"
      className="border-b border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 break-words">{t("freePlanExpiredReadOnly")}</p>
        <Link
          href="/billing/plans"
          className="inline-flex min-h-11 shrink-0 touch-manipulation items-center font-medium underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          {t("upgradeNow")}
        </Link>
      </div>
    </div>
  );
}
