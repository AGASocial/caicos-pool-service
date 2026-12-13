"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { MailCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";

export const RESEND_COOLDOWN_SECONDS = 60;

type FormData = { email: string };

/** KAN-278: request a reset link. Always shows the same neutral confirmation. */
export function ForgotPasswordForm() {
  const t = useTranslations();
  const locale = useLocale();
  const [sentTo, setSentTo] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = React.useState(0);

  const schema = React.useMemo(
    () =>
      z.object({
        email: z.string().trim().min(1, t("enterYourEmail")).email(t("invalidEmailAddress")),
      }),
    [t],
  );
  const form = useForm<FormData>({ resolver: zodResolver(schema), defaultValues: { email: "" } });

  React.useEffect(() => {
    if (secondsLeft <= 0) return;
    const id = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [secondsLeft]);

  async function requestLink(email: string) {
    setIsLoading(true);
    setFormError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, locale }),
      });
      if (res.status === 429) {
        setFormError(t("tooManyAttempts"));
        return;
      }
      if (res.status === 400) {
        form.setError("email", { message: t("invalidEmailAddress") });
        setSentTo(null);
        return;
      }
      if (!res.ok) {
        setFormError(t("resetRequestFailed"));
        return;
      }
      setSentTo(email);
      setSecondsLeft(RESEND_COOLDOWN_SECONDS);
    } catch {
      setFormError(t("resetRequestFailed"));
    } finally {
      setIsLoading(false);
    }
  }

  const spinner = (
    <div className="h-4 w-4 animate-spin rounded-full border-2 border-background border-t-transparent" aria-hidden="true" />
  );

  return (
    <div className="mx-auto p-4 flex w-full flex-col justify-center space-y-6 sm:w-[350px] rounded-lg">
      {sentTo ? (
        <div className="flex flex-col space-y-4 text-center" data-testid="reset-email-sent">
          <MailCheck className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
          <h1 className="text-2xl font-semibold tracking-tight">{t("resetEmailSentTitle")}</h1>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {t("resetEmailSentBody")}
          </p>
          {formError && (
            <div role="alert" className="rounded-md bg-destructive/15 border border-destructive/30 px-4 py-3 text-sm text-destructive">
              {formError}
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            className="w-full"
            disabled={secondsLeft > 0 || isLoading}
            onClick={() => requestLink(sentTo)}
          >
            {isLoading ? (
              <span className="flex items-center gap-2">{spinner}{t("sendingResetLink")}</span>
            ) : secondsLeft > 0 ? (
              t("resendLinkIn", { seconds: secondsLeft })
            ) : (
              t("resendLink")
            )}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-col space-y-2 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">{t("forgotPasswordTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t("forgotPasswordSubtitle")}</p>
          </div>
          {formError && (
            <div role="alert" className="rounded-md bg-destructive/15 border border-destructive/30 px-4 py-3 text-sm text-destructive">
              {formError}
            </div>
          )}
          <Form {...form}>
            <form onSubmit={form.handleSubmit((d) => requestLink(d.email.trim()))} className="space-y-4" noValidate>
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t("email")}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="name@example.com"
                        type="email"
                        autoComplete="email"
                        disabled={isLoading}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <span className="flex items-center gap-2">{spinner}{t("sendingResetLink")}</span>
                ) : (
                  t("sendResetLink")
                )}
              </Button>
            </form>
          </Form>
        </>
      )}
      <p className="text-center text-sm">
        <Link href="/auth/login" className="text-muted-foreground underline underline-offset-4 hover:text-primary">
          ← {t("backToSignIn")}
        </Link>
      </p>
    </div>
  );
}
