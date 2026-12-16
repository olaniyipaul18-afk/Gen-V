import type { Response } from 'express';
import { query } from '../db/client.js';
import { signAuthToken, type AuthTokenPayload } from '../lib/crypto.js';

const IS_PROD = process.env.NODE_ENV === 'production';

export function setSessionCookie(res: Response, token: string) {
  res.cookie('genv_session', token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'lax',
    maxAge: 14 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function setFoundersSessionCookie(res: Response, token: string) {
  res.cookie('genv_founders_session', token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export async function issueFoundersSessionToken(res: Response, userId: string): Promise<string> {
  const resRow = await query<{ id: string; email: string; roles: string[] }>(
    `SELECT
       u.id,
       u.email,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY[]::text[]
       ) AS roles
     FROM users u
     WHERE u.id = $1`,
    [userId]
  );
  const row = resRow.rows[0];
  if (!row || !Array.isArray(row.roles) || !row.roles.includes('founder')) {
    throw new Error('Unauthorized Founder session request');
  }
  const token = signAuthToken({
    userId: row.id,
    email: row.email,
    roles: row.roles,
    portalScope: 'FOUNDERS_ISOLATED',
  });
  setFoundersSessionCookie(res, token);
  return token;
}

/**
 * Issues a signed authentication session token backed strictly by PostgreSQL.
 * No user account, payment status, role, channel linkage, or receipt is ever
 * synthesized from client-side JWT snapshots.
 */
export async function issueFreshSessionToken(res: Response, userId: string): Promise<string> {
  const resRow = await query<{ id: string; email: string; roles: string[] }>(
    `SELECT
       u.id,
       u.email,
       COALESCE(
         ARRAY(
           SELECT r.slug FROM user_roles ur
           JOIN roles r ON r.id = ur.role_id
           WHERE ur.user_id = u.id
         ),
         ARRAY['creator']::text[]
       ) AS roles
     FROM users u
     WHERE u.id = $1`,
    [userId]
  );

  const row = resRow.rows[0];
  if (!row) {
    throw new Error('User not found while issuing session token');
  }

  const token = signAuthToken({
    userId: row.id,
    email: row.email,
    roles: row.roles,
    portalScope: 'REGULAR',
  });

  setSessionCookie(res, token);
  return token;
}

/**
 * Verifies that the user referenced by a valid JWT exists in the persistent database.
 * Never fabricates or rehydrates ephemeral accounts or subscription approvals.
 */
export async function rehydrateServerlessUserIfMissing(decoded: AuthTokenPayload): Promise<boolean> {
  if (!decoded.userId) return false;
  const existing = await query<{ id: string }>(`SELECT id FROM users WHERE id = $1`, [
    decoded.userId,
  ]);
  return existing.rows.length > 0;
}
