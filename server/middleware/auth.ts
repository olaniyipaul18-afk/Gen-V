import type { Request, Response, NextFunction } from 'express';
import { query } from '../db/client.js';
import { verifyAuthToken } from '../lib/crypto.js';
import { rehydrateServerlessUserIfMissing } from '../services/sessionSnapshot.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  isDemo: boolean;
  roles: string[];
  permissionTiers: string[];
  memberStatus: string;
  onboardingCompleted: boolean;
  displayName: string;
  portalScope?: 'REGULAR' | 'FOUNDERS_ISOLATED';
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      founderUser?: AuthenticatedUser;
    }
  }
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies?.genv_session) {
    return req.cookies.genv_session;
  }
  return null;
}

export function extractFoundersToken(req: Request): string | null {
  const headerToken = req.headers['x-founders-token'];
  if (typeof headerToken === 'string' && headerToken.trim()) {
    return headerToken.trim();
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies?.genv_founders_session) {
    return req.cookies.genv_founders_session;
  }
  return null;
}

export function getHighestRoleForRls(roles: string[]): string {
  if (roles.includes('founder')) return 'founder';
  if (roles.includes('community_admin')) return 'community_admin';
  if (roles.includes('admin_moderator')) return 'admin_moderator';
  if (roles.includes('pod_leader')) return 'pod_leader';
  return 'creator';
}

const USER_LOOKUP_SQL = `SELECT
   u.id,
   u.email,
   u.is_demo,
   cp.member_status,
   p.onboarding_completed,
   p.display_name,
   COALESCE(
     ARRAY(
       SELECT r.slug FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = u.id
     ),
     ARRAY['creator']::text[]
   ) AS roles,
   COALESCE(
     ARRAY(
       SELECT DISTINCT r.permission_tier FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = u.id
     ),
     ARRAY['creator']::text[]
   ) AS permission_tiers
 FROM users u
 LEFT JOIN creator_profiles cp ON cp.user_id = u.id
 LEFT JOIN profiles p ON p.user_id = u.id
 WHERE u.id = $1`;

export async function attachUserIfPresent(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractToken(req);
    if (!token) return next();
    const decoded = verifyAuthToken(token);
    if (!decoded?.userId) return next();
    // Isolated Founders tokens are strictly scoped to /api/founders/* and do not leak into regular session context
    if (decoded.portalScope === 'FOUNDERS_ISOLATED') return next();

    let userRes = await query<{
      id: string;
      email: string;
      is_demo: boolean;
      member_status: string | null;
      onboarding_completed: boolean | null;
      display_name: string | null;
      roles: string[];
      permission_tiers: string[];
    }>(USER_LOOKUP_SQL, [decoded.userId]);

    if (userRes.rows.length === 0 && decoded.email) {
      if (decoded.isDemo) {
        userRes = await query(
          USER_LOOKUP_SQL.replace('WHERE u.id = $1', 'WHERE u.email = $1 AND u.is_demo = TRUE'),
          [decoded.email]
        );
      } else {
        const rehydrated = await rehydrateServerlessUserIfMissing(decoded);
        if (rehydrated) {
          userRes = await query(USER_LOOKUP_SQL, [decoded.userId]);
        }
      }
    }

    if (userRes.rows.length > 0) {
      const row = userRes.rows[0];
      req.user = {
        id: row.id,
        email: row.email,
        isDemo: row.is_demo,
        roles: row.roles,
        permissionTiers: row.permission_tiers || row.roles,
        memberStatus: row.member_status || 'ACTIVE',
        onboardingCompleted: Boolean(row.onboarding_completed),
        displayName: row.display_name || row.email.split('@')[0],
        portalScope: 'REGULAR',
      };
    }
    next();
  } catch {
    next();
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Please sign in to access your GEN V workspace.' });
    return;
  }
  if (req.user.memberStatus === 'EVICTED') {
    res.status(403).json({ error: 'This account has been removed from GEN V by Community Administration.' });
    return;
  }
  next();
}

export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const effective = new Set([...req.user.roles, ...(req.user.permissionTiers || [])]);
    if (effective.has('founder')) {
      next();
      return;
    }
    const hasPermission = allowedRoles.some((r) => effective.has(r));
    if (!hasPermission) {
      res.status(403).json({
        error: 'You do not have permission to perform this action.',
      });
      return;
    }
    next();
  };
}

/**
 * Strict server-side authorization for the isolated /founders portal & /api/founders/* routes.
 * Rejects unauthenticated requests, regular Creator/Pod Leader/Admin tokens, and any user
 * whose database roles do not actively include 'founder'.
 */
export async function requireFounderPortal(req: Request, res: Response, next: NextFunction) {
  try {
    const token = extractFoundersToken(req);
    if (!token) {
      res.status(401).json({ error: 'Founders authentication required. Sign in at /founders.' });
      return;
    }
    const decoded = verifyAuthToken(token);
    if (!decoded?.userId || decoded.portalScope !== 'FOUNDERS_ISOLATED') {
      res.status(403).json({
        error: 'Access denied. Isolated Founders Portal credentials are required for this resource.',
      });
      return;
    }

    let userRes = await query<{
      id: string;
      email: string;
      is_demo: boolean;
      member_status: string | null;
      onboarding_completed: boolean | null;
      display_name: string | null;
      roles: string[];
      permission_tiers: string[];
    }>(USER_LOOKUP_SQL, [decoded.userId]);

    // Handle serverless cold-start UUID rotation for pre-seeded Founder accounts by verified email
    if (userRes.rows.length === 0 && decoded.email) {
      userRes = await query(
        USER_LOOKUP_SQL.replace('WHERE u.id = $1', 'WHERE u.email = $1'),
        [decoded.email]
      );
    }

    const row = userRes.rows[0];
    if (!row || !row.roles.includes('founder')) {
      res.status(403).json({
        error: 'Access denied. Only verified Founders may access the Founders Control Center.',
      });
      return;
    }

    req.founderUser = {
      id: row.id,
      email: row.email,
      isDemo: row.is_demo,
      roles: row.roles,
      permissionTiers: row.permission_tiers || row.roles,
      memberStatus: row.member_status || 'ACTIVE',
      onboardingCompleted: Boolean(row.onboarding_completed),
      displayName: row.display_name || row.email,
      portalScope: 'FOUNDERS_ISOLATED',
    };
    next();
  } catch {
    res.status(403).json({ error: 'Founders session verification failed.' });
  }
}
