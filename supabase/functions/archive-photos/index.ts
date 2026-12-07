/**
 * Superseded (KAN-32). The photo archive now runs from the admin portal as a Vercel cron
 * (`/api/cron/archive-photos`). This function touches no data and always answers 410.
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
