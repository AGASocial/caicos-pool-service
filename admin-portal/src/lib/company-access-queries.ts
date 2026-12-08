"use client";

import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import type { CompanyAccessMode } from "@/lib/company-access";

export const companyAccessQueryKey = ["billing", "access-mode"] as const;
export const trialStatusQueryKey = ["billing", "trial-status"] as const;

export interface CompanyAccessPayload {
  accessMode: CompanyAccessMode;
  code?: string;
  expiryDate?: string | null;
  daysRemaining?: number | null;
}

export interface TrialBannerPayload {
  level: "none" | "info" | "prominent" | "urgent" | "paused";
  day: number | null;
  daysLeft: number | null;
  trialEndsAt: string | null;
}

export interface TrialStatusPayload {
  role: string | null;
  canManageBilling: boolean;
  trialEligible: boolean;
  trialDays: number;
  status: string | null;
  trialStartedAt: string | null;
  trialEndsAt: string | null;
  hasPaymentMethod: boolean;
  banner: TrialBannerPayload;
}

async function fetchAccessMode(): Promise<CompanyAccessPayload> {
  const res = await fetch("/api/billing/access-mode", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch access mode");
  const json = await res.json();
  return (json.data ?? json) as CompanyAccessPayload;
}

async function fetchTrialStatus(): Promise<TrialStatusPayload> {
  const res = await fetch("/api/billing/trial-status", { credentials: "include" });
  if (!res.ok) throw new Error("Failed to fetch trial status");
  const json = await res.json();
  return (json.data ?? json) as TrialStatusPayload;
}

export function useCompanyAccess(options?: { enabled?: boolean }) {
  const { user, loading } = useAuth();
  const enabled = (options?.enabled ?? true) && !!user?.id && !loading;

  return useQuery({
    queryKey: [...companyAccessQueryKey, user?.id ?? ""] as const,
    queryFn: fetchAccessMode,
    staleTime: 60 * 1000,
    enabled,
  });
}

export function useIsReadOnly(options?: { enabled?: boolean }): boolean {
  const { data } = useCompanyAccess(options);
  return data?.accessMode === "read_only";
}

export function useTrialStatus(options?: { enabled?: boolean }) {
  const { user, loading } = useAuth();
  const enabled = (options?.enabled ?? true) && !!user?.id && !loading;

  return useQuery({
    queryKey: [...trialStatusQueryKey, user?.id ?? ""] as const,
    queryFn: fetchTrialStatus,
    staleTime: 60 * 1000,
    enabled,
  });
}
