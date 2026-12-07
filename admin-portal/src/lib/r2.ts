/**
 * Cloudflare R2 (S3-compatible) client for the visit-photo archive (KAN-32).
 * Server-only. Never log the config values.
 */
import { GetObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export const ARCHIVE_URL_TTL_SEC = 3600;

export type R2Config = {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
};

type Env = Record<string, string | undefined>;

/** Null unless all four R2 variables are set. Presence alone never enables archiving. */
export function getR2Config(env: Env = process.env): R2Config | null {
  const endpoint = env.R2_ENDPOINT?.trim();
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = env.R2_BUCKET_NAME?.trim();
  if (!endpoint || !accessKeyId || !secretAccessKey || !bucket) return null;
  return { endpoint, accessKeyId, secretAccessKey, bucket };
}

export function createR2Client(config: R2Config): S3Client {
  return new S3Client({
    endpoint: config.endpoint,
    region: 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  });
}

/** Short-lived GET URL for one archived object. */
export function presignArchiveUrl(
  client: S3Client,
  bucket: string,
  key: string,
  expiresIn: number = ARCHIVE_URL_TTL_SEC,
): Promise<string> {
  return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn });
}
