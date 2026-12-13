"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { PasswordInput } from "@/components/auth/password-input";
import { supabase } from "@/lib/supabase";

type FormData = { password: string; confirm: string };
type Status = "checking" | "ready" | "expired";

/** KAN-278: set a new password with the recovery session, then sign out and go to login. */
export function ResetPasswordForm({ linkExpired = false }: { linkExpired?: boolean }) {
  const t = useTranslations();
  const router = useRouter();
  const [status, setStatus] = React.useState<Status>(linkExpired ? "expired" : "checking");
  const [isLoading, setIsLoading] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const schema = React.useMemo(
    () =>
      z
        .object({
          password: z.string().min(8, t("passwordMin8Error")).max(100, t("passwordMax100Error")),
          confirm: z.string(),
        })
        .refine((d) => d.password === d.confirm, { message: t("passwordsDontMatch"), path: ["confirm"] }),
    [t],
  );
  const form = useForm<FormData>({ resolver: zodResolver(schema), defaultValues: { password: "", confirm: "" } });

  React.useEffect(() => {
    if (linkExpired) return;
    let cancelled = false;
    supabase.auth.getUser().then(({ data }) => {
      if (!cancelled) setStatus(data.user ? "ready" : "expired");
    });
    return () => {
      cancelled = true;
    };
  }, [linkExpired]);

  async function onSubmit(data: FormData) {
    setIsLoading(true);
    setFormError(null);
    try {
      const { error } = await supabase.auth.updateUser({ password: data.password });
      if (error) {
        if (error.code === "same_password") {
          form.setError("password", { message: t("passwordSameAsOld") });
        } else if (error.code === "weak_password") {
          form.setError("password", { message: t("passwordMin8Error") });
        } else if (error.status === 401 || error.code === "session_not_found" || error.code === "session_expired") {
          setStatus("expired");
        } else {
          setFormError(t("passwordUpdateFailed"));
        }
        return;
      }
      await supabase.auth.signOut();
      window.dispatchEvent(new Event("auth-changed"));
      router.replace("/auth/login?reset=success");
    } catch {
      setFormError(t("passwordUpdateFailed"));
    } finally {
      setIsLoading(false);
    }
  }

  if (status === "checking") {
    return (
      <div className="flex items-center justify-center gap-3 p-8 text-muted-foreground" role="status" aria-live="polite">
        <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
      </div>
    );
  }

  if (status === "expired") {
    return (
      <div className="mx-auto p-4 flex w-full flex-col justify-center space-y-4 text-center sm:w-[350px]" data-testid="reset-link-expired">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-600" aria-hidden="true" />
        <p role="alert" className="text-base font-medium">{t("resetLinkExpired")}</p>
        <Button asChild className="w-full">
          <Link href="/auth/forgot-password">{t("sendNewLink")}</Link>
        </Button>
        <p className="text-sm">
          <Link href="/auth/login" className="text-muted-foreground underline underline-offset-4 hover:text-primary">
            ← {t("backToSignIn")}
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto p-4 flex w-full flex-col justify-center space-y-6 sm:w-[350px] rounded-lg">
      <div className="flex flex-col space-y-2 text-center">
        <h1 className="text-2xl font-semibold tracking-tight">{t("setNewPasswordTitle")}</h1>
      </div>
      {formError && (
        <div role="alert" className="rounded-md bg-destructive/15 border border-destructive/30 px-4 py-3 text-sm text-destructive">
          {formError}
        </div>
      )}
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField
            control={form.control}
            name="password"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("newPassword")}</FormLabel>
                <FormControl>
                  <PasswordInput autoComplete="new-password" disabled={isLoading} {...field} />
                </FormControl>
                <FormDescription>{t("passwordRuleMin8")}</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="confirm"
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t("confirmNewPassword")}</FormLabel>
                <FormControl>
                  <PasswordInput autoComplete="new-password" disabled={isLoading} {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <Button type="submit" className="w-full" disabled={isLoading}>
            {isLoading ? (
              <span className="flex items-center gap-2">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-background border-t-transparent" aria-hidden="true" />
                {t("savingNewPassword")}
              </span>
            ) : (
              t("saveNewPassword")
            )}
          </Button>
        </form>
      </Form>
    </div>
  );
}
