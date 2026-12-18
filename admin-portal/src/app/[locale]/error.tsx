"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

export default function LocaleError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const eventId =
    (error as { eventId?: string }).eventId || error.digest || undefined;

  useEffect(() => {
    try {
      Sentry.captureException(error);
    } catch {
      // no-op
    }
  }, [error]);

  return (
    <main
      role="alert"
      className="mx-auto flex min-h-[50vh] max-w-lg flex-col items-center justify-center gap-4 px-4 py-16 text-center"
      data-testid="locale-error-boundary"
    >
      <h1 className="text-2xl font-semibold tracking-tight text-pretty">
        {t("errorBoundary.title")}
      </h1>
      <p className="text-muted-foreground break-words">
        {t("errorBoundary.body")}
      </p>
      {eventId ? (
        <p className="text-sm text-muted-foreground break-all">
          {t("errorBoundary.errorId", { id: eventId })}
        </p>
      ) : null}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
        <Button
          type="button"
          className="min-h-11 touch-manipulation"
          onClick={() => reset()}
        >
          {t("errorBoundary.retry")}
        </Button>
        <Button
          asChild
          variant="outline"
          className="min-h-11 touch-manipulation"
        >
          <Link href="/dashboard" locale={locale}>
            {t("errorBoundary.goHome")}
          </Link>
        </Button>
      </div>
    </main>
  );
}
