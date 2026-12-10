"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { AuthCardLayout } from "@/components/auth/auth-card-layout";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

function ResetPasswordContent() {
  const searchParams = useSearchParams();
  return <ResetPasswordForm linkExpired={searchParams.get("error") === "link_expired"} />;
}

export default function ResetPasswordPage() {
  return (
    <AuthCardLayout>
      <Suspense fallback={null}>
        <ResetPasswordContent />
      </Suspense>
    </AuthCardLayout>
  );
}
