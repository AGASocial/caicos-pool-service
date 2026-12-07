/**
 * KAN-32 — move visit photos older than the plan's hot window from Supabase Storage
 * (`report-photos`) to Cloudflare R2.
 *
 * Off unless PHOTO_ARCHIVE_ENABLED is 1/true/yes; R2 keys alone never start it. Each photo is
 * downloaded → PutObject → HeadObject (size must match) → row flipped to `archive` → only then is
 * the Supabase object removed. Rows are never hard-deleted and `storage_path` is kept as history.
 * The summary carries ids and step names only (no secrets, no paths, no customer data).
 */
import { HeadObjectCommand, PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isPaidSubscriptionEffective } from '@/lib/billing/subscription-utils';
import { planLimitsFromFeatures } from '@/lib/plan-limits';

export const HOT_BUCKET = 'report-photos';
export const DEFAULT_BATCH_SIZE = 50;
export const MAX_BATCH_SIZE = 200;
const DEFAULT_HOT_DAYS = 30;
const ACTIVE_SUB_STATUSES = ['active', 'trialing', 'past_due'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Env = Record<string, string | undefined>;
type R2Sender = Pick<S3Client, 'send'>;

export type ArchiveStep = 'download' | 'upload' | 'verify' | 'update' | 'remove';

export type ArchiveSummary = {
  enabled: boolean;
  reason?: 'disabled' | 'r2_not_configured' | 'no_allowlist';
  dry_run: boolean;
  companies: number;
  eligible: number;
  archived: number;
  failed: number;
  errors: { photo_id: string; step: ArchiveStep }[];
  /** Archived and verified, but the hot object could not be removed (orphan in Supabase). */
  warnings: { photo_id: string; step: 'remove' }[];
  company_errors: { company_id: string; step: 'plan' | 'query' }[];
  /** Dry run only. */
  eligible_ids?: string[];
};

export type CompanyArchivePlan = { planId: string; provider: string | null; hotDays: number };

type EligiblePhoto = {
  id: string;
  company_id: string;
  storage_path: string;
  storage_tier: string | null;
  created_at: string;
};

function truthy(value: string | undefined): boolean {
  return ['1', 'true', 'yes'].includes((value ?? '').trim().toLowerCase());
}

export function isArchiveEnabled(env: Env = process.env): boolean {
  return truthy(env.PHOTO_ARCHIVE_ENABLED);
}

/** Comma-separated company UUIDs; anything that is not a UUID is ignored. */
export function parseCompanyAllowlist(env: Env = process.env): string[] {
  const ids = (env.PHOTO_ARCHIVE_COMPANY_ALLOWLIST ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => UUID_RE.test(s));
  return [...new Set(ids)];
}

export function parseBatchSize(env: Env = process.env): number {
  const raw = env.PHOTO_ARCHIVE_BATCH_SIZE?.trim();
  const n = raw ? Math.floor(Number(raw)) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_BATCH_SIZE;
  return Math.min(MAX_BATCH_SIZE, Math.max(1, n));
}

/** `{company_id}/{yyyy}/{photo_id}{.ext}` — extension taken from the hot path. */
export function archiveKeyFor(photo: { id: string; company_id: string; storage_path: string; created_at: string }): string {
  const year = new Date(photo.created_at).getUTCFullYear();
  return `${photo.company_id}/${year}/${photo.id}${extensionOf(photo.storage_path)}`;
}

function extensionOf(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot).toLowerCase() : '';
}

const CONTENT_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.webm': 'video/webm',
  '.3gp': 'video/3gpp',
};

function contentTypeFor(path: string, blobType: string | undefined): string {
  if (blobType && blobType !== 'application/octet-stream') return blobType;
  return CONTENT_TYPES[extensionOf(path)] ?? 'application/octet-stream';
}

/**
 * Same rules as getUserPlanLimits for the company owner, read-only: an effective paid
 * subscription gives its plan, anything else falls back to Free.
 */
export async function resolveCompanyArchivePlan(admin: SupabaseClient, companyId: string): Promise<CompanyArchivePlan> {
  const { data: owner } = await admin
    .from('cadenza_profiles')
    .select('id')
    .eq('company_id', companyId)
    .eq('role', 'owner')
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  let planId = 'plan_free';
  if (owner?.id) {
    const { data: sub } = await admin
      .from('cadenza_billing_subscriptions')
      .select('plan_id, status, current_period_end')
      .eq('user_id', owner.id as string)
      .in('status', ACTIVE_SUB_STATUSES)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (
      sub &&
      isPaidSubscriptionEffective({
        planId: sub.plan_id as string,
        status: sub.status as string,
        currentPeriodEnd: (sub.current_period_end as string | null) ?? null,
      })
    ) {
      planId = sub.plan_id as string;
    }
  }

  const { data: plan } = await admin.from('cadenza_billing_plans').select('features').eq('id', planId).maybeSingle();
  const limits = planLimitsFromFeatures((plan?.features as Record<string, unknown> | null) ?? null);
  const hot = Number(limits.photo_hot_storage_days);
  return {
    planId,
    provider: limits.photo_archive_provider,
    hotDays: Number.isFinite(hot) && hot > 0 ? hot : DEFAULT_HOT_DAYS,
  };
}

async function listAllCompanyIds(admin: SupabaseClient): Promise<string[]> {
  const ids: string[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await admin
      .from('cadenza_companies')
      .select('id')
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error('Failed to list companies');
    ids.push(...(data ?? []).map((r) => String(r.id)));
    if (!data || data.length < pageSize) return ids;
  }
}

export type RunPhotoArchiveOptions = {
  admin: SupabaseClient;
  r2: R2Sender | null;
  bucket: string | null;
  env?: Env;
  now?: Date;
  dryRun?: boolean;
  resolvePlan?: (admin: SupabaseClient, companyId: string) => Promise<CompanyArchivePlan>;
};

export async function runPhotoArchive(opts: RunPhotoArchiveOptions): Promise<ArchiveSummary> {
  const env = opts.env ?? process.env;
  const now = opts.now ?? new Date();
  const dryRun = Boolean(opts.dryRun);
  const resolvePlan = opts.resolvePlan ?? resolveCompanyArchivePlan;
  const summary: ArchiveSummary = {
    enabled: false,
    dry_run: dryRun,
    companies: 0,
    eligible: 0,
    archived: 0,
    failed: 0,
    errors: [],
    warnings: [],
    company_errors: [],
  };

  if (!isArchiveEnabled(env)) return { ...summary, reason: 'disabled' };
  if (!opts.r2 || !opts.bucket) return { ...summary, reason: 'r2_not_configured' };
  const allowlist = parseCompanyAllowlist(env);
  if (!allowlist.length && !truthy(env.PHOTO_ARCHIVE_ALL_COMPANIES)) return { ...summary, reason: 'no_allowlist' };

  summary.enabled = true;
  const { admin } = opts;
  const r2 = opts.r2;
  const bucket = opts.bucket;
  const batchSize = parseBatchSize(env);
  const companyIds = allowlist.length ? allowlist : await listAllCompanyIds(admin);

  const candidates: EligiblePhoto[] = [];
  for (const companyId of companyIds) {
    let plan: CompanyArchivePlan;
    try {
      plan = await resolvePlan(admin, companyId);
    } catch {
      summary.company_errors.push({ company_id: companyId, step: 'plan' });
      continue;
    }
    if (plan.provider !== 'r2') continue;
    summary.companies += 1;

    const cutoff = new Date(now.getTime() - plan.hotDays * 86_400_000).toISOString();
    const { data, error } = await admin
      .from('cadenza_report_photos')
      .select('id, company_id, storage_path, storage_tier, created_at')
      .eq('company_id', companyId)
      .or('storage_tier.eq.hot,storage_tier.is.null')
      .eq('is_deleted', false)
      .not('storage_path', 'is', null)
      .lt('created_at', cutoff)
      .order('created_at', { ascending: true })
      .limit(batchSize);
    if (error) {
      summary.company_errors.push({ company_id: companyId, step: 'query' });
      continue;
    }
    candidates.push(...((data ?? []) as EligiblePhoto[]).filter((p) => p.storage_path && p.company_id === companyId));
  }

  const batch = candidates
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .slice(0, batchSize);
  summary.eligible = batch.length;

  if (dryRun) return { ...summary, eligible_ids: batch.map((p) => p.id) };

  for (const photo of batch) {
    const outcome = await archiveOne(admin, r2, bucket, photo, now);
    if (outcome === 'archived' || outcome === 'archived_orphan') {
      summary.archived += 1;
      if (outcome === 'archived_orphan') summary.warnings.push({ photo_id: photo.id, step: 'remove' });
    } else {
      summary.failed += 1;
      summary.errors.push({ photo_id: photo.id, step: outcome });
      console.warn(`photo-archive: ${photo.id} failed at ${outcome}`);
    }
  }
  return summary;
}

async function archiveOne(
  admin: SupabaseClient,
  r2: R2Sender,
  bucket: string,
  photo: EligiblePhoto,
  now: Date,
): Promise<'archived' | 'archived_orphan' | Exclude<ArchiveStep, 'remove'>> {
  let body: Uint8Array;
  let contentType: string;
  try {
    const { data: blob, error } = await admin.storage.from(HOT_BUCKET).download(photo.storage_path);
    if (error || !blob) return 'download';
    body = new Uint8Array(await blob.arrayBuffer());
    contentType = contentTypeFor(photo.storage_path, blob.type);
  } catch {
    return 'download';
  }
  if (body.byteLength === 0) return 'download';

  const key = archiveKeyFor(photo);
  try {
    await r2.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        ContentLength: body.byteLength,
        Metadata: { photo_id: photo.id, company_id: photo.company_id },
      }),
    );
  } catch {
    return 'upload';
  }

  try {
    const head = (await r2.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))) as { ContentLength?: number };
    if (Number(head?.ContentLength) !== body.byteLength) return 'verify';
  } catch {
    return 'verify';
  }

  let update = admin
    .from('cadenza_report_photos')
    .update({
      storage_tier: 'archive',
      archive_key: key,
      archived_at: now.toISOString(),
      size_bytes: body.byteLength,
    })
    .eq('id', photo.id)
    .eq('company_id', photo.company_id);
  // Guard on the tier we read so a concurrent change is never overwritten.
  update = photo.storage_tier === null ? update.is('storage_tier', null) : update.eq('storage_tier', 'hot');
  try {
    const { data: updated, error } = await update.select('id');
    if (error || !updated?.length) return 'update';
  } catch {
    return 'update';
  }

  try {
    const { error } = await admin.storage.from(HOT_BUCKET).remove([photo.storage_path]);
    if (error) return 'archived_orphan';
  } catch {
    return 'archived_orphan';
  }
  return 'archived';
}
