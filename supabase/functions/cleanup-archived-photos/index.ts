/**
 * Superseded (KAN-32). Retention cleanup is disabled and is not scheduled anywhere. This function
 * touches no data and always answers 410.
 */

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';

serve(() =>
  new Response(
    JSON.stringify({
      error: 'superseded',
      message: 'Use /api/cron/archive-photos (admin-portal). Cleanup is disabled (KAN-32).',
    }),
    { status: 410, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } },
  )
);
