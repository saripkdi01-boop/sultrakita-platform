/**
 * R2 Unified Upload Library — satu pintu untuk semua upload file di SukiApps.
 *
 * Dipakai oleh: marketplace listing, properti, avatar, dokumen, beranda.
 * Mendukung R2_ENDPOINT langsung atau diturunkan dari R2_ACCOUNT_ID.
 */
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

export interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBaseUrl: string;
}

/**
 * Resolve konfigurasi R2 dari env.
 * Prioritas endpoint: R2_ENDPOINT > R2_S3_ENDPOINT > diturunkan dari R2_ACCOUNT_ID.
 * Return null jika konfigurasi tidak lengkap (caller wajib handle dengan pesan user-friendly).
 */
export function getR2Config(): R2Config | null {
  const endpoint =
    process.env.R2_ENDPOINT ||
    process.env.R2_S3_ENDPOINT ||
    (process.env.R2_ACCOUNT_ID ? `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com` : '');
  const bucket = process.env.R2_BUCKET || process.env.R2_BUCKET_NAME || '';
  const accessKeyId = process.env.R2_ACCESS_KEY_ID || '';
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY || '';
  const publicBaseUrl = (process.env.R2_PUBLIC_BASE_URL || '').replace(/\/$/, '');

  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  return { endpoint, bucket, accessKeyId, secretAccessKey, publicBaseUrl };
}

/** Buat S3Client yang terkonfigurasi untuk R2. Throw jika config tidak lengkap. */
export function createR2Client(): { client: S3Client; config: R2Config } {
  const config = getR2Config();
  if (!config) throw new Error('Storage media belum dikonfigurasi.');
  const client = new S3Client({
    region: 'auto',
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    requestChecksumCalculation: 'WHEN_REQUIRED',
  });
  return { client, config };
}

/** URL publik untuk object key. Fallback ke endpoint S3 jika publicBaseUrl kosong. */
export function getR2PublicUrl(key: string): string {
  const config = getR2Config();
  const base = config?.publicBaseUrl || config?.endpoint.replace(/\/$/, '') || '';
  return `${base}/${key}`;
}

/** Sanitasi nama file agar aman untuk object key. */
export function sanitizeFileName(fileName: string): string {
  return fileName.toLowerCase().replace(/[^a-z0-9._-]/g, '-').slice(-120);
}

export interface PresignedUploadOptions {
  prefix: string;
  fileName: string;
  contentType: string;
  /** Ukuran file sebenarnya, ikut ditandatangani. */
  size: number;
  maxBytes: number;
  allowedTypes: string[];
  needsPublicUrl?: boolean;
}

export interface PresignedUploadResult {
  url: string;
  headers: Record<string, string>;
  key: string;
  publicUrl: string | null;
}

const isDocumentKey = (key: string) => key.includes('/document/');

/** Dokumen wajib di bucket privat; gagal bila belum dikonfigurasi. */
export function bucketForKey(key: string): string {
  const config = getR2Config();
  const bucket = isDocumentKey(key) ? process.env.R2_DOCUMENT_BUCKET : config?.bucket;
  if (!config || !bucket || (isDocumentKey(key) && bucket === config.bucket)) {
    throw new Error('Storage media belum dikonfigurasi.');
  }
  return bucket;
}

export async function createR2PresignedUpload(opts: PresignedUploadOptions): Promise<PresignedUploadResult> {
  const { client } = createR2Client();
  if (opts.allowedTypes.length > 0 && !opts.allowedTypes.includes(opts.contentType)) {
    throw new Error('Tipe file tidak diizinkan.');
  }
  if (!Number.isInteger(opts.size) || opts.size < 1 || !Number.isFinite(opts.maxBytes) || opts.size > opts.maxBytes) {
    throw new Error('Ukuran file tidak valid.');
  }

  const datePrefix = new Date().toISOString().slice(0, 10);
  const key = `${opts.prefix}/${datePrefix}/${randomUUID()}-${sanitizeFileName(opts.fileName)}`;
  const url = await getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: bucketForKey(key), Key: key, ContentType: opts.contentType, ContentLength: opts.size }),
    { expiresIn: 600, signableHeaders: new Set(['content-type', 'content-length']) },
  );

  const isPublic = opts.needsPublicUrl !== false && !isDocumentKey(key);
  return { url, headers: { 'Content-Type': opts.contentType }, key, publicUrl: isPublic ? getR2PublicUrl(key) : null };
}
