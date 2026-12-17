"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import {
  messageForLocale,
  pickEffectiveStatus,
  type SystemStatusRow,
  type SystemStatusSeverity,
} from "@/lib/system-status";
import { cn } from "@/lib/utils";

const POLL_MS = 60_000;
const DISMISS_KEY_PREFIX = "cadenza_system_status_dismissed:";

function dismissKey(id: string): string {
  return `${DISMISS_KEY_PREFIX}${id}`;
}

function isDismissed(id: string): boolean {
  try {
    return sessionStorage.getItem(dismissKey(id)) === "1";
  } catch {
    return false;
  }
}

function setDismissed(id: string): void {
  try {
    sessionStorage.setItem(dismissKey(id), "1");
  } catch {
    // ignore
  }
}

function severityStyles(severity: SystemStatusSeverity): string {
  switch (severity) {
    case "info":
      return "border-sky-600 bg-sky-100 text-sky-950 dark:border-sky-400 dark:bg-sky-950 dark:text-sky-50";
    case "warning":
      return "border-amber-700 bg-amber-100 text-amber-950 dark:border-amber-400 dark:bg-amber-950 dark:text-amber-50";
    case "critical":
      return "border-red-800 bg-red-100 text-red-950 dark:border-red-400 dark:bg-red-950 dark:text-red-50";
  }
}

function severityLabelKey(severity: SystemStatusSeverity): string {
  switch (severity) {
    case "info":
      return "systemStatus.severityInfo";
    case "warning":
      return "systemStatus.severityWarning";
    case "critical":
      return "systemStatus.severityCritical";
  }
}

async function fetchActiveStatus(): Promise<SystemStatusRow | null> {
  const { data, error } = await supabase
    .from("cadenza_system_status")
    .select(
      "id, active, severity, message_en, message_es, link_url, starts_at, ends_at",
    )
    .eq("active", true);

  if (error || !data) {
    // Silent fail: table may not exist yet, or network error (spec).
    return null;
  }

  return pickEffectiveStatus(data as SystemStatusRow[]);
}

export function SystemStatusBanner() {
  const t = useTranslations();
  const locale = useLocale();
  const [dismissed, setDismissedState] = useState(false);

  const { data: status, isFetched } = useQuery({
    queryKey: ["system-status", "active"],
    queryFn: fetchActiveStatus,
    refetchInterval: POLL_MS,
    staleTime: POLL_MS / 2,
    retry: false,
  });

  if (!isFetched || !status) return null;
  if (status.severity !== "critical" && (dismissed || isDismissed(status.id))) {
    return null;
  }

  const isCritical = status.severity === "critical";
  const message = messageForLocale(status, locale);

  return (
    <div
      role={isCritical ? "alert" : "status"}
      aria-live={isCritical ? "assertive" : "polite"}
      data-testid="system-status-banner"
      data-severity={status.severity}
      className={cn(
        "border-b px-4 py-3 text-sm motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none",
        severityStyles(status.severity),
      )}
    >
      <div className="mx-auto flex max-w-7xl gap-3 items-start sm:items-center">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-medium text-pretty">{t(severityLabelKey(status.severity))}</p>
          <p className="min-w-0 break-words text-pretty">{message}</p>
          {status.link_url ? (
            <a
              href={status.link_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {t("systemStatus.learnMore")}
            </a>
          ) : null}
        </div>
        {!isCritical ? (
          <button
            type="button"
            aria-label={t("systemStatus.dismiss")}
            className="inline-flex h-11 w-11 shrink-0 touch-manipulation items-center justify-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            onClick={() => {
              setDismissed(status.id);
              setDismissedState(true);
            }}
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  );
}
