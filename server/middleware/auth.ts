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
  membershipStatus: string;
  subscriptionExpiresAt: string | null;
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
  if (roles.includes('community_admin') || roles.includes('admin_moderator')) return 'community_admin';
  if (roles.includes('pod_leader')) return 'pod_leader';
  return 'creator';
}

const USER_LOOKUP_SQL = `SELECT
   u.id,
   u.email,
   u.is_demo,
   cp.member_status,
   cp.membership_status,
   cp.subscription_expires_at,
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
    if (decoded.portalScope === 'FOUNDERS_ISOLATED') return next();

    let userRes = await query<{
      id: string;
      email: string;
      is_demo: boolean;
      member_status: string | null;
      membership_status: string | null;
      subscription_expires_at: string | null;
      onboarding_completed: boolean | null;
      display_name: string | null;
      roles: string[];
      permission_tiers: string[];
    }>(USER_LOOKUP_SQL, [decoded.userId]);

    if (userRes.rows.length === 0 && decoded.email) {
      const rehydrated = await rehydrateServerlessUserIfMissing(decoded);
      if (rehydrated) {
        userRes = await query(USER_LOOKUP_SQL, [decoded.userId]);
      }
    }

    if (userRes.rows.length > 0) {
      const row = userRes.rows[0];
      req.user = {
        id: row.id,
        email: row.email,
        isDemo: Boolean(row.is_demo),
        roles: row.roles,
        permissionTiers: row.permission_tiers || row.roles,
        memberStatus: row.member_status || 'ACTIVE',
        membershipStatus: row.membership_status || 'PENDING_VERIFICATION',
        subscriptionExpiresAt: row.subscription_expires_at || null,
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
    res.status(403).json({
      error: 'This account has been removed from GEN V by Platform Administration.',
    });
    return;
  }
  next();
}

/**
 * Enforces Part 2D & Part 4 Member Account Access Control on the backend:
 * Blocks access to Member Dashboard, Creator Assignments, Pod Activities, Community features,
 * and other subscription-protected features until a Founder approves the payment!
 */
export function requireActiveSubscription(req: Request, res: Response, next: NextFunction) {
  if (!req.user) {
    res.status(401).json({ error: 'Please sign in to access your GEN V workspace.' });
    return;
  }
  if (req.user.memberStatus === 'EVICTED') {
    res.status(403).json({
      error: 'This account has been removed from GEN V by Platform Administration.',
    });
    return;
  }

  // Admins with WAIVED status or active Founders bypass member payment hold
  const effective = new Set([...req.user.roles, ...(req.user.permissionTiers || [])]);
  if (effective.has('founder') || req.user.membershipStatus === 'WAIVED') {
    next();
    return;
  }

  if (!req.user.onboardingCompleted) {
    res.status(403).json({
      code: 'ONBOARDING_INCOMPLETE',
      error: 'Please complete your account onboarding steps first.',
    });
    return;
  }

  const memStatus = req.user.membershipStatus;
  if (memStatus === 'PENDING_VERIFICATION' || memStatus === 'PENDING') {
    res.status(403).json({
      code: 'PAYMENT_PENDING_VERIFICATION',
      error:
        'Your payment is still under verification. Your account will become accessible once the Founder team confirms your payment.',
    });
    return;
  }

  if (memStatus === 'REJECTED') {
    res.status(403).json({
      code: 'PAYMENT_REJECTED',
      error:
        'Your payment receipt was not approved. Please review the rejection reason and submit a corrected payment screenshot.',
    });
    return;
  }

  if (memStatus !== 'ACTIVE') {
    res.status(403).json({
      code: 'SUBSCRIPTION_INACTIVE',
      error: 'An active verified subscription is required to access GEN V member features.',
    });
    return;
  }

  if (req.user.subscriptionExpiresAt) {
    const expMs = Date.parse(req.user.subscriptionExpiresAt);
    if (expMs > 0 && expMs < Date.now() - 24 * 3600 * 1000) {
      res.status(403).json({
        code: 'SUBSCRIPTION_EXPIRED',
        error:
          'Your GEN V subscription has expired. Please submit a renewal bank transfer receipt to continue.',
      });
      return;
    }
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
 * Strict server-side authorization for the isolated Founder Portal & /api/founders/* routes.
 * Rejects unauthenticated requests, regular Member/Pod Leader/Admin tokens, and any user
 * whose database roles do not actively include 'founder'.
 */
export async function requireFounderPortal(req: Request, res: Response, next: NextFunction) {
  try {
    const token = extractFoundersToken(req);
    if (!token) {
      res.status(401).json({ error: 'Founder authentication required.' });
      return;
    }
    const decoded = verifyAuthToken(token);
    if (!decoded?.userId || decoded.portalScope !== 'FOUNDERS_ISOLATED') {
      res.status(403).json({
        error: 'Access denied. Isolated Founder Portal credentials are required for this resource.',
      });
      return;
    }

    const userRes = await query<{
      id: string;
      email: string;
      is_demo: boolean;
      member_status: string | null;
      membership_status: string | null;
      subscription_expires_at: string | null;
      onboarding_completed: boolean | null;
      display_name: string | null;
      roles: string[];
      permission_tiers: string[];
    }>(USER_LOOKUP_SQL, [decoded.userId]);

    const row = userRes.rows[0];
    if (!row || !row.roles.includes('founder')) {
      res.status(403).json({
        error: 'Access denied. Only verified Founders may access the Founder Portal.',
      });
      return;
    }

    req.founderUser = {
      id: row.id,
      email: row.email,
      isDemo: Boolean(row.is_demo),
      roles: row.roles,
      permissionTiers: row.permission_tiers || row.roles,
      memberStatus: row.member_status || 'ACTIVE',
      membershipStatus: 'WAIVED',
      subscriptionExpiresAt: null,
      onboardingCompleted: Boolean(row.onboarding_completed),
      displayName: row.display_name || row.email,
      portalScope: 'FOUNDERS_ISOLATED',
    };
    next();
  } catch {
    res.status(403).json({ error: 'Founder session verification failed.' });
  }
}
