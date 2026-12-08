"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { useTrialStatus } from "@/lib/company-access-queries";
import { cn } from "@/lib/utils";

export function TrialBanner() {
  const t = useTranslations();
  const locale = useLocale();
  const { data, isLoading } = useTrialStatus();

  if (isLoading || !data?.canManageBilling) return null;

  const { banner } = data;
  if (!banner || banner.level === "none") return null;

  const dateLabel = banner.trialEndsAt
    ? new Date(banner.trialEndsAt).toLocaleDateString(locale, {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : "";

  const message =
    banner.level === "paused"
      ? t("trialBannerPaused")
      : banner.level === "urgent"
        ? t("trialBannerUrgent", {
            days: banner.daysLeft ?? 0,
            date: dateLabel,
          })
        : banner.level === "prominent"
          ? t("trialBannerProminent", {
              days: banner.daysLeft ?? 0,
              date: dateLabel,
            })
          : t("trialBannerInfo", { date: dateLabel });

  const isAlert = banner.level === "urgent" || banner.level === "paused";

  return (
    <div
      role={isAlert ? "alert" : "status"}
      data-testid="trial-banner"
      data-level={banner.level}
      className={cn(
        "border-b px-4 py-3 text-sm",
        banner.level === "info" &&
          "border-sky-500/40 bg-sky-500/10 text-sky-950 dark:text-sky-100",
        banner.level === "prominent" &&
          "border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-100",
        (banner.level === "urgent" || banner.level === "paused") &&
          "border-red-600/40 bg-red-600/10 text-red-900 dark:text-red-100",
      )}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 break-words">{message}</p>
        <Link
          href="/billing"
          className="inline-flex min-h-11 w-full shrink-0 touch-manipulation items-center justify-center rounded-md border border-current/30 bg-background/40 px-3 py-2 text-sm font-medium underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:w-auto"
        >
          {t("trialAddCardCta")}
        </Link>
      </div>
    </div>
  );
}
