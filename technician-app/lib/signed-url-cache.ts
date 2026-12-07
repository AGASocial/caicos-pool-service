import { supabase } from '@/lib/supabase';

const REFRESH_WINDOW_MS = 5 * 60 * 1000;
const SIGNED_URL_TTL_SEC = 3600;

type CachedEntry = { signedUrl: string; expiresAt: number };

const cache = new Map<string, CachedEntry>();

export type PhotoRow = {
  id: string;
  storage_path: string | null;
  storage_tier?: string | null;
  archive_key?: string | null;
};

function needsRefresh(entry: CachedEntry): boolean {
  return Date.now() >= entry.expiresAt - REFRESH_WINDOW_MS;
}

function adminApiBase(): string | null {
  const raw = process.env.EXPO_PUBLIC_ADMIN_API_URL?.trim();
  if (!raw) return null;
  return raw.replace(/\/+$/, '');
}

/** Batch-resolve signed URLs; cache hits skip network, stale entries refresh within 5min of expiry. */
export async function getSignedUrls(paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];

  const result: string[] = new Array(paths.length);
  const toRefresh: { path: string; index: number }[] = [];

  paths.forEach((path, index) => {
    const entry = cache.get(path);
    if (entry && !needsRefresh(entry)) {
      result[index] = entry.signedUrl;
    } else {
      toRefresh.push({ path, index });
    }
  });

  if (toRefresh.length > 0) {
    const { data, error } = await supabase.storage
      .from('report-photos')
      .createSignedUrls(
        toRefresh.map((r) => r.path),
        SIGNED_URL_TTL_SEC
      );
    if (error || !data) {
      toRefresh.forEach(({ index }) => {
        result[index] = '';
      });
    } else {
      const expiresAt = Date.now() + SIGNED_URL_TTL_SEC * 1000;
      toRefresh.forEach(({ path, index }, i) => {
        const signedUrl = data[i]?.signedUrl ?? '';
        result[index] = signedUrl;
        if (signedUrl) {
          cache.set(path, { signedUrl, expiresAt });
        }
      });
    }
  }

  return result;
}

/** Archived photos live in R2; the portal signs them after checking the user's company. */
async function getArchivedUrl(photoId: string, accessToken: string, base: string): Promise<string> {
  const cacheKey = `archive:${photoId}`;
  const entry = cache.get(cacheKey);
  if (entry && !needsRefresh(entry)) return entry.signedUrl;

  try {
    const res = await fetch(`${base}/api/photos/${encodeURIComponent(photoId)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return '';
    const body = (await res.json()) as { url?: string; expires_in?: number };
    if (!body.url) return '';
    const ttlSec = Number(body.expires_in) > 0 ? Number(body.expires_in) : SIGNED_URL_TTL_SEC;
    cache.set(cacheKey, { signedUrl: body.url, expiresAt: Date.now() + ttlSec * 1000 });
    return body.url;
  } catch {
    return '';
  }
}

/** URLs aligned with `rows` ('' when unavailable): hot rows via report-photos, archived via the portal. */
export async function getPhotoUrls(rows: PhotoRow[]): Promise<string[]> {
  const result: string[] = rows.map(() => '');
  const hot: { index: number; path: string }[] = [];
  const archived: { index: number; id: string }[] = [];
  rows.forEach((row, index) => {
    if (row.storage_tier === 'archive') archived.push({ index, id: row.id });
    else if (row.storage_path) hot.push({ index, path: row.storage_path });
  });

  if (hot.length) {
    const urls = await getSignedUrls(hot.map((h) => h.path));
    hot.forEach((h, i) => {
      result[h.index] = urls[i] ?? '';
    });
  }

  if (archived.length) {
    const base = adminApiBase();
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const token = session?.access_token;
    if (base && token) {
      const urls = await Promise.all(archived.map((a) => getArchivedUrl(a.id, token, base)));
      archived.forEach((a, i) => {
        result[a.index] = urls[i];
      });
    }
  }

  return result;
}
