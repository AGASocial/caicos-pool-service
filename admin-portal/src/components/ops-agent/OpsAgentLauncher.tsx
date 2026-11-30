'use client';

import { useCallback, useEffect, useState } from 'react';
import OpsAgentAssistant from '@/components/ops-agent/OpsAgentAssistant';

type OpsAgentStatus = { enabled: boolean; capReached: boolean };

const HIDDEN: OpsAgentStatus = { enabled: false, capReached: false };

async function loadStatus(signal?: AbortSignal): Promise<OpsAgentStatus> {
  try {
    const res = await fetch('/api/ops-agent/status', { signal, cache: 'no-store' });
    if (!res.ok) return HIDDEN;
    const body = (await res.json()) as { enabled?: boolean; capReached?: boolean };
    return { enabled: body.enabled === true, capReached: body.capReached === true };
  } catch {
    return HIDDEN;
  }
}

/**
 * KAN-202: header entry point for the read-only operations assistant.
 *
 * Renders nothing (no button, no shortcut, no panel) until `GET /api/ops-agent/status` says the
 * feature is on for this user (flag on and an office role).
 */
export default function OpsAgentLauncher() {
  const [status, setStatus] = useState<OpsAgentStatus>(HIDDEN);

  useEffect(() => {
    const controller = new AbortController();
    void loadStatus(controller.signal).then((next) => {
      if (!controller.signal.aborted) setStatus(next);
    });
    return () => controller.abort();
  }, []);

  const refresh = useCallback(async () => {
    setStatus(await loadStatus());
  }, []);

  if (!status.enabled) return null;
  return <OpsAgentAssistant capReached={status.capReached} onRefreshStatus={refresh} />;
}
