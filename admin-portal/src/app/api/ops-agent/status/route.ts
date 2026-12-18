import { NextResponse } from 'next/server';
import { resolveOpsAgentAccess } from '@/lib/ops-agent/access';
import { getOpsAgentCapStatus, OpsAgentSchemaPendingError } from '@/lib/ops-agent/cap';
import { logError } from '@/lib/observability/log-error';

export const dynamic = 'force-dynamic';

/**
 * GET /api/ops-agent/status — `{ enabled }` for the header button (KAN-202).
 *
 * 401 without auth. `enabled` is false when the flag is off or the role is not an office role.
 * For eligible users it also reports `capReached` so the Sheet can show the paused state on
 * open. Never calls the model or any tool.
 */
export async function GET() {
  const access = await resolveOpsAgentAccess();
  if (!access.ok) {
    if (access.denial.status === 401) {
      return NextResponse.json({ error: access.denial.error }, { status: 401 });
    }
    return NextResponse.json({ enabled: false });
  }

  try {
    const cap = await getOpsAgentCapStatus(access.client, access.companyId);
    return NextResponse.json({ enabled: true, capReached: cap.overCap });
  } catch (error) {
    if (error instanceof OpsAgentSchemaPendingError) {
      // Schema not applied yet: hide the entry point rather than show a broken panel.
      return NextResponse.json({ enabled: false });
    }
    logError('GET /api/ops-agent/status failed:', error instanceof Error ? error.message : error);
    return NextResponse.json({ enabled: true, capReached: false });
  }
}
