import crypto from 'node:crypto';
import { query } from '../db/client.js';
import { decryptAtRest, encryptAtRest } from '../lib/crypto.js';
import { getSupabaseAdminClient, isSupabaseStorageConfigured } from '../lib/supabase.js';

export const RECEIPTS_BUCKET = 'payment-receipts';
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024; // 5 MB

export type AllowedReceiptMime = 'image/jpeg' | 'image/png' | 'image/webp';

export interface ParsedReceiptImage {
  buffer: Buffer;
  mimeType: AllowedReceiptMime;
  extension: 'jpg' | 'png' | 'webp';
  sizeBytes: number;
  safeFileName: string;
}

let bucketReadyPromise: Promise<void> | null = null;

function detectImageMagicBytes(buf: Buffer): { mimeType: AllowedReceiptMime; extension: 'jpg' | 'png' | 'webp' } | null {
  if (buf.length < 12) return null;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' };
  }

  // WebP: "RIFF" .... "WEBP"
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return { mimeType: 'image/webp', extension: 'webp' };
  }

  return null;
}

export function parseAndValidateReceiptDataUrl(
  rawDataUrl: unknown,
  rawFileName: unknown
): ParsedReceiptImage {
  if (typeof rawDataUrl !== 'string' || !rawDataUrl.trim()) {
    throw new Error('Please select a payment screenshot image (JPG, JPEG, PNG, or WebP) to upload.');
  }

  const trimmed = rawDataUrl.trim();
  const match = trimmed.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) {
    throw new Error('Unsupported file format. Upload a valid JPG, JPEG, PNG, or WebP screenshot.');
  }

  const base64Payload = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(base64Payload, 'base64');

  if (buffer.length === 0) {
    throw new Error('Uploaded payment screenshot is empty.');
  }
  if (buffer.length > MAX_RECEIPT_BYTES) {
    throw new Error('Payment screenshot exceeds the 5 MB maximum size limit.');
  }

  const detected = detectImageMagicBytes(buffer);
  if (!detected) {
    throw new Error('File content is not a valid JPG, PNG, or WebP image.');
  }

  const baseName =
    typeof rawFileName === 'string' && rawFileName.trim()
      ? rawFileName
          .trim()
          .replace(/[^a-zA-Z0-9._-]+/g, '_')
          .replace(/\.[^.]+$/, '')
          .slice(0, 60)
      : 'receipt';

  return {
    buffer,
    mimeType: detected.mimeType,
    extension: detected.extension,
    sizeBytes: buffer.length,
    safeFileName: `${baseName || 'receipt'}.${detected.extension}`,
  };
}

async function ensurePrivateReceiptsBucket(): Promise<void> {
  const supabase = getSupabaseAdminClient();
  if (!supabase) return;

  if (!bucketReadyPromise) {
    bucketReadyPromise = (async () => {
      const { data: existing, error: getErr } = await supabase.storage.getBucket(RECEIPTS_BUCKET);
      if (getErr || !existing) {
        await supabase.storage.createBucket(RECEIPTS_BUCKET, {
          public: false,
          fileSizeLimit: MAX_RECEIPT_BYTES,
          allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        });
      } else if (existing.public) {
        await supabase.storage.updateBucket(RECEIPTS_BUCKET, {
          public: false,
          fileSizeLimit: MAX_RECEIPT_BYTES,
          allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        });
      }
    })().catch((err) => {
      bucketReadyPromise = null;
      throw err;
    });
  }
  await bucketReadyPromise;
}

export async function storePrivatePaymentReceipt(params: {
  submissionId: string;
  userId: string;
  parsed: ParsedReceiptImage;
}): Promise<{ bucket: string; storagePath: string; backend: 'SUPABASE_STORAGE' | 'ENCRYPTED_PG' }> {
  const { submissionId, userId, parsed } = params;
  const nonce = crypto.randomBytes(6).toString('hex');
  const storagePath = `${userId}/${submissionId}-${nonce}.${parsed.extension}`;

  if (isSupabaseStorageConfigured()) {
    const supabase = getSupabaseAdminClient()!;
    await ensurePrivateReceiptsBucket();
    const { error } = await supabase.storage
      .from(RECEIPTS_BUCKET)
      .upload(storagePath, parsed.buffer, {
        contentType: parsed.mimeType,
        cacheControl: '3600',
        upsert: false,
      });

    if (error) {
      throw new Error(`Failed to store receipt in Supabase Storage: ${error.message}`);
    }

    return {
      bucket: RECEIPTS_BUCKET,
      storagePath,
      backend: 'SUPABASE_STORAGE',
    };
  }

  // Encrypted database storage when external Supabase Storage credentials are not yet provided
  const encrypted = encryptAtRest(parsed.buffer.toString('base64'));
  if (!encrypted) {
    throw new Error('Failed to encrypt receipt payload.');
  }

  await query(
    `INSERT INTO payment_receipt_blobs (payment_submission_id, encrypted_base64)
     VALUES ($1, $2)
     ON CONFLICT (payment_submission_id) DO UPDATE SET encrypted_base64 = EXCLUDED.encrypted_base64`,
    [submissionId, encrypted]
  );

  return {
    bucket: RECEIPTS_BUCKET,
    storagePath,
    backend: 'ENCRYPTED_PG',
  };
}

export async function readPrivatePaymentReceipt(params: {
  submissionId: string;
  bucket: string;
  storagePath: string;
  mimeType: string;
}): Promise<{ buffer: Buffer; mimeType: string }> {
  const { submissionId, bucket, storagePath, mimeType } = params;

  if (isSupabaseStorageConfigured()) {
    const supabase = getSupabaseAdminClient()!;
    const { data, error } = await supabase.storage.from(bucket || RECEIPTS_BUCKET).download(storagePath);
    if (!error && data) {
      const ab = await data.arrayBuffer();
      return { buffer: Buffer.from(ab), mimeType };
    }
  }

  const blobRes = await query<{ encrypted_base64: string }>(
    `SELECT encrypted_base64 FROM payment_receipt_blobs WHERE payment_submission_id = $1`,
    [submissionId]
  );
  if (blobRes.rows.length === 0) {
    throw new Error('Payment receipt file could not be located in private storage.');
  }
  const plainB64 = decryptAtRest(blobRes.rows[0].encrypted_base64);
  if (!plainB64) {
    throw new Error('Failed to decrypt stored payment receipt.');
  }
  return {
    buffer: Buffer.from(plainB64, 'base64'),
    mimeType,
  };
}
