/**
 * KAN-32 — one signing path for visit photos, hot (Supabase `report-photos`) or archived (R2).
 * Viewing does not depend on PHOTO_ARCHIVE_ENABLED, so archived files stay visible with the
 * archive job switched off. An archive key is only signed when it sits under the caller's
 * company prefix.
 */
import type { S3Client } from '@aws-sdk/client-s3';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ARCHIVE_URL_TTL_SEC, createR2Client, getR2Config, presignArchiveUrl } from '@/lib/r2';
import { withPhotoUrls, type RawReportPhoto, type ReportPhoto } from '@/lib/service-report';

export const HOT_PHOTO_BUCKET = 'report-photos';
export const PHOTO_URL_TTL_SEC = 3600;

export type SignablePhoto = {
  id: string;
  company_id?: string | null;
  storage_path?: string | null;
  storage_tier?: string | null;
  archive_key?: string | null;
};

export type ArchiveSigner = { client: S3Client; bucket: string };

export function isArchiveTier(photo: Pick<SignablePhoto, 'storage_tier'>): boolean {
  return photo.storage_tier === 'archive';
}

/** True when `archive_key` may be signed for `companyId` (prefix match, and the row's company if known). */
export function archiveKeyBelongsTo(photo: SignablePhoto, companyId: string): boolean {
  if (!companyId || !photo.archive_key) return false;
  if (photo.company_id && photo.company_id !== companyId) return false;
  return photo.archive_key.startsWith(`${companyId}/`) && !photo.archive_key.includes('..');
}

/** Archive signer from env, or null when any R2 variable is missing. */
export function archiveSignerFromEnv(): ArchiveSigner | null {
  const config = getR2Config();
  return config ? { client: createR2Client(config), bucket: config.bucket } : null;
}

/**
 * Signed URLs aligned with `rows` (null when the row cannot be signed). Hot rows are batch-signed
 * with the caller's Supabase client (RLS applies); archive rows are presigned against R2.
 */
export async function signReportPhotoUrls(
  supabase: SupabaseClient,
  rows: SignablePhoto[],
  opts: { companyId: string; archive?: ArchiveSigner | null },
): Promise<(string | null)[]> {
  const urls: (string | null)[] = rows.map(() => null);
  if (!rows.length) return urls;

  const hot: { index: number; path: string }[] = [];
  const archived: { index: number; key: string }[] = [];
  rows.forEach((row, index) => {
    if (isArchiveTier(row)) {
      if (archiveKeyBelongsTo(row, opts.companyId)) archived.push({ index, key: row.archive_key! });
    } else if (row.storage_path) {
      if (!row.company_id || row.company_id === opts.companyId) hot.push({ index, path: row.storage_path });
    }
  });

  if (hot.length) {
    const { data } = await supabase.storage
      .from(HOT_PHOTO_BUCKET)
      .createSignedUrls(
        hot.map((h) => h.path),
        PHOTO_URL_TTL_SEC,
      );
    hot.forEach((h, i) => {
      urls[h.index] = data?.[i]?.signedUrl ?? null;
    });
  }

  if (archived.length) {
    const signer = opts.archive === undefined ? archiveSignerFromEnv() : opts.archive;
    if (signer) {
      await Promise.all(
        archived.map(async (a) => {
          try {
            urls[a.index] = await presignArchiveUrl(signer.client, signer.bucket, a.key, ARCHIVE_URL_TTL_SEC);
          } catch {
            urls[a.index] = null;
          }
        }),
      );
    }
  }

  return urls;
}

/** Job report photos with hot or archived URLs (`service-report.ts` stays client-safe). */
export async function attachSignedPhotoUrls(
  supabase: SupabaseClient,
  photos: RawReportPhoto[],
  opts: { companyId: string },
): Promise<ReportPhoto[]> {
  if (!photos.length) return [];
  return withPhotoUrls(photos, await signReportPhotoUrls(supabase, photos, opts));
}
