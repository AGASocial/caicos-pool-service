/**
 * GET /api/photos/[id] - Short-lived signed URL for one visit photo (hot or archived).
 * Auth: portal cookie session or `Authorization: Bearer <access_token>` (technician app).
 */

import { NextRequest, NextResponse } from 'next/server';
import { createVoiceNotesRouteClient } from '@/lib/voice-notes/auth';
import type { CadenzaSupabaseClient } from '@/lib/supabase-cadenza';
import {
  HOT_PHOTO_BUCKET,
  PHOTO_URL_TTL_SEC,
  archiveKeyBelongsTo,
  archiveSignerFromEnv,
  isArchiveTier,
} from '@/lib/photo-urls';
import { ARCHIVE_URL_TTL_SEC, presignArchiveUrl } from '@/lib/r2';

const NO_STORE = { 'Cache-Control': 'no-store' };

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE });
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: photoId } = await params;
    const { supabase, user } = await createVoiceNotesRouteClient(request);
    if (!user) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const client = supabase as unknown as CadenzaSupabaseClient;
    const { data: profile } = await client
      .from('cadenza_profiles')
      .select('company_id')
      .eq('id', user.id)
      .maybeSingle();
    const companyId = (profile?.company_id as string | undefined) ?? null;
    if (!companyId) {
      return json({ error: 'Forbidden' }, 403);
    }

    const { data: photo } = await client
      .from('cadenza_report_photos')
      .select('id, company_id, storage_tier, storage_path, archive_key, is_deleted')
      .eq('id', photoId)
      .maybeSingle();

    if (!photo || photo.is_deleted) {
      return json({ error: 'Photo not found' }, 404);
    }
    if (photo.company_id !== companyId) {
      return json({ error: 'Forbidden' }, 403);
    }

    const row = {
      id: String(photo.id),
      company_id: String(photo.company_id),
      storage_tier: (photo.storage_tier as string | null) ?? null,
      storage_path: (photo.storage_path as string | null) ?? null,
      archive_key: (photo.archive_key as string | null) ?? null,
    };

    if (isArchiveTier(row)) {
      if (!archiveKeyBelongsTo(row, companyId)) {
        return json({ error: 'Forbidden' }, 403);
      }
      const signer = archiveSignerFromEnv();
      if (!signer) {
        return json({ error: 'archive_unavailable' }, 503);
      }
      try {
        const url = await presignArchiveUrl(signer.client, signer.bucket, row.archive_key!, ARCHIVE_URL_TTL_SEC);
        return json({ url, storage_tier: 'archive', expires_in: ARCHIVE_URL_TTL_SEC });
      } catch {
        return json({ error: 'archive_unavailable' }, 503);
      }
    }

    if (!row.storage_path) {
      return json({ error: 'Photo not found' }, 404);
    }
    const { data } = await supabase.storage.from(HOT_PHOTO_BUCKET).createSignedUrl(row.storage_path, PHOTO_URL_TTL_SEC);
    if (!data?.signedUrl) {
      return json({ error: 'Failed to get photo URL' }, 500);
    }
    return json({ url: data.signedUrl, storage_tier: 'hot', expires_in: PHOTO_URL_TTL_SEC });
  } catch (error) {
    console.error('Error getting photo URL:', error instanceof Error ? error.name : 'unknown');
    return json({ error: 'Failed to get photo URL' }, 500);
  }
}
