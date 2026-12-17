"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

/**
 * Root error UI — must not depend on the broken app layout (KAN-293).
 * Locale defaults to Spanish (app default); cookie override when readable.
 */
function resolveLocale(): "en" | "es" {
  if (typeof document === "undefined") return "es";
  const match = document.cookie.match(/(?:^|;\s*)NEXT_LOCALE=([^;]+)/);
  const value = match?.[1];
  return value === "en" ? "en" : "es";
}

const COPY = {
  en: {
    title: "Something went wrong",
    body: "We couldn’t show this page. Try again. If it keeps happening, contact support with the error ID.",
    retry: "Try again",
    errorId: "Error ID",
    goHome: "Go to Today",
  },
  es: {
    title: "Algo salió mal",
    body: "No pudimos mostrar esta página. Reintenta. Si sigue pasando, contacta soporte con el ID de error.",
    retry: "Reintentar",
    errorId: "ID de error",
    goHome: "Ir a Hoy",
  },
} as const;

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const locale = resolveLocale();
  const t = COPY[locale];
  const eventId =
    (error as { eventId?: string }).eventId ||
    error.digest ||
    undefined;

  useEffect(() => {
    try {
      Sentry.captureException(error);
    } catch {
      // no-op when Sentry unset
    }
  }, [error]);

  return (
    <html lang={locale}>
      <body
        style={{
          margin: 0,
          fontFamily:
            "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif",
          background: "#faf7f2",
          color: "#15191f",
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 24,
        }}
      >
        <main
          role="alert"
          style={{ maxWidth: 420, width: "100%", textAlign: "center" }}
        >
          <h1 style={{ fontSize: 24, marginBottom: 8 }}>{t.title}</h1>
          <p style={{ marginBottom: 16, lineHeight: 1.5 }}>{t.body}</p>
          {eventId ? (
            <p
              style={{
                fontSize: 13,
                marginBottom: 20,
                wordBreak: "break-all",
                opacity: 0.8,
              }}
            >
              {t.errorId}: {eventId}
            </p>
          ) : null}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 12,
              justifyContent: "center",
            }}
          >
            <button
              type="button"
              onClick={() => reset()}
              style={{
                minHeight: 44,
                minWidth: 120,
                padding: "10px 16px",
                borderRadius: 8,
                border: "1px solid #15191f",
                background: "#15191f",
                color: "#faf7f2",
                fontSize: 14,
              }}
            >
              {t.retry}
            </button>
            <a
              href={`/${locale}/dashboard`}
              style={{
                minHeight: 44,
                minWidth: 120,
                padding: "10px 16px",
                borderRadius: 8,
                border: "1px solid #15191f",
                background: "transparent",
                color: "#15191f",
                fontSize: 14,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {t.goHome}
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
