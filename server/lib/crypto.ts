import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

const DEFAULT_HEX_KEY = '4f8b2e9a7c1d6f3e0b5a8d2c9f4e7a1b6d0c3f8e2a5b9d4c7f1e6a0b3d8c5f2e';

function getEncryptionKey(): Buffer {
  const hex = process.env.ENCRYPTION_KEY_HEX || DEFAULT_HEX_KEY;
  if (hex.length === 64) {
    return Buffer.from(hex, 'hex');
  }
  return crypto.createHash('sha256').update(hex).digest();
}

/**
 * Encrypts sensitive strings (phone numbers, OAuth tokens) at rest using AES-256-GCM (MVP.pdf §17).
 */
export function encryptAtRest(plaintext: string | null | undefined): string | null {
  if (!plaintext) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts AES-256-GCM ciphertext only for authorized callers (owner, Pod Leader of member's pod, or Admin).
 */
export function decryptAtRest(ciphertext: string | null | undefined): string | null {
  if (!ciphertext) return null;
  if (!ciphertext.startsWith('v1:')) return null;
  try {
    const [, ivHex, tagHex, encHex] = ciphertext.split(':');
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivHex, 'hex')
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(encHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export interface UserSessionSnapshot {
  fn?: string;
  dn?: string;
  country?: string;
  city?: string;
  tz?: string;
  bio?: string;
  ph?: string | null;
  altPh?: string | null;
  adult?: boolean;
  ndpa?: boolean;
  terms?: boolean;
  step?: number;
  done?: boolean;
  nicheId?: number | null;
  niches?: number[];
  trackId?: number | null;
  freq?: number;
  collab?: boolean;
  mentor?: boolean;
  mem?: string;
  chUrl?: string;
  chName?: string;
  chHandle?: string;
  chDesc?: string;
  chCat?: string;
  chMode?: string;
  chStat?: string;
  subs?: number;
  wh?: number;
  sv?: number;
  vc?: number;
  why?: string;
  podNum?: number | null;
}

export interface AuthTokenPayload {
  userId: string;
  email: string;
  roles: string[];
  portalScope?: 'REGULAR' | 'FOUNDERS_ISOLATED';
  isDemo?: boolean;
  phash?: string;
  snap?: UserSessionSnapshot;
}

const JWT_SECRET = process.env.JWT_SECRET || 'genv-dev-jwt-secret-change-in-production-2026';

export function signAuthToken(payload: AuthTokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '14d' });
}

export function verifyAuthToken(token: string): AuthTokenPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthTokenPayload;
  } catch {
    return null;
  }
}
