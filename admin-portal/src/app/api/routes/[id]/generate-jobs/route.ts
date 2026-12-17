import { NextRequest, NextResponse } from 'next/server';
import { after } from 'next/server';
import { createAuthenticatedRouteClient } from '@/lib/supabase-server';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import { generateRouteJobsForDate } from '@/lib/generate-route-jobs-for-date';
import { pickSegmentForDate, toScheduleRow } from '@/lib/route-stop-schedule';
import { loadSchedulesByStopId } from '@/lib/route-stop-schedules-db';
import { stopMatchesDate } from '@/lib/schedule';
import { supabaseAdmin } from '@/lib/supabase-admin';
import { logError } from '@/lib/observability/log-error';

const ASYNC_JOB_THRESHOLD = 25;

async function processJobGenerationRun(runId: string, routeId: string, dateOnly: string) {
  const client = supabaseAdmin as unknown as CadenzaSupabaseClient;

  await client
    .from('cadenza_job_generation_runs')
    .update({ status: 'processing' })
    .eq('id', runId);

  try {
    const result = await generateRouteJobsForDate(client, routeId, dateOnly);
    await client
      .from('cadenza_job_generation_runs')
      .update({ status: 'completed', result })
      .eq('id', runId);
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Internal server error';
    logError(`Job generation run ${runId} failed:`, e);
    await client
      .from('cadenza_job_generation_runs')
      .update({
        status: 'failed',
        result: { error: message },
      })
      .eq('id', runId);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: routeId } = await params;
  const { supabase, user } = await createAuthenticatedRouteClient();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await request.json();
    const dateStr = body?.date;

    if (!dateStr || typeof dateStr !== 'string') {
      return NextResponse.json(
        { error: 'date is required (YYYY-MM-DD)' },
        { status: 400 }
      );
    }

    const scheduledDate = new Date(dateStr);
    if (Number.isNaN(scheduledDate.getTime())) {
      return NextResponse.json(
        { error: 'Invalid date' },
        { status: 400 }
      );
    }

    const dateOnly = dateStr.slice(0, 10);
    const client = supabase as unknown as CadenzaSupabaseClient;

    const { data: route, error: routeError } = await client
      .from('cadenza_routes')
      .select('id, company_id, technician_id')
      .eq('id', routeId)
      .single();

    if (routeError || !route) {
      return NextResponse.json(
        { error: 'Route not found' },
        { status: 404 }
      );
    }

    const { data: stops, error: stopsError } = await client
      .from('cadenza_route_stops')
      .select('id, property_id, stop_order')
      .eq('route_id', routeId)
      .order('stop_order', { ascending: true });

    if (stopsError || !stops?.length) {
      return NextResponse.json(
        { error: 'Route has no stops' },
        { status: 400 }
      );
    }

    const stopRows = stops as Array<{ id: string; property_id: string; stop_order: number }>;
    const scheduleByStop = await loadSchedulesByStopId(
      client,
      stopRows.map((s) => s.id)
    );

    const matchingStops = stopRows.filter((s) => {
      const seg = pickSegmentForDate(scheduleByStop.get(s.id) ?? [], dateOnly);
      if (!seg) return false;
      return stopMatchesDate(toScheduleRow(seg), dateOnly);
    });

    if (matchingStops.length === 0) {
      return NextResponse.json({
        created: 0,
        skipped_no_pattern_match: stops.length,
        date: dateOnly,
        jobs: [],
        message:
          'No stops match this date (check each stop weekday and weekly/monthly pattern).',
      });
    }

    const { data: existingRows, error: existingErr } = await client
      .from('cadenza_service_jobs')
      .select('property_id')
      .eq('route_id', routeId)
      .eq('scheduled_date', dateOnly)
      .eq('job_source', 'route');

    if (existingErr) {
      logError('Supabase error checking existing route jobs:', existingErr);
      return NextResponse.json({ error: existingErr.message }, { status: 500 });
    }

    const already = new Set(
      (existingRows ?? []).map((r: { property_id: string }) => r.property_id)
    );
    const jobsToCreate = matchingStops.filter((stop) => !already.has(stop.property_id)).length;

    if (jobsToCreate > ASYNC_JOB_THRESHOLD) {
      const { data: run, error: runError } = await client
        .from('cadenza_job_generation_runs')
        .insert({
          route_id: routeId,
          scheduled_date: dateOnly,
          status: 'pending',
        })
        .select('id')
        .single();

      if (runError || !run) {
        logError('Failed to create job generation run:', runError);
        return NextResponse.json(
          { error: runError?.message ?? 'Failed to queue job generation' },
          { status: 500 }
        );
      }

      const generationId = run.id as string;
      after(() => processJobGenerationRun(generationId, routeId, dateOnly));

      return NextResponse.json(
        {
          generation_id: generationId,
          status: 'pending',
          date: dateOnly,
          jobs_to_create: jobsToCreate,
        },
        { status: 202 }
      );
    }

    const result = await generateRouteJobsForDate(client, routeId, dateOnly);
    return NextResponse.json(result);
  } catch (e) {
    logError('POST /api/routes/[id]/generate-jobs error:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
