import type { NextFunction, Request, Response } from 'express';
import { and, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { businessMembers, businesses, users } from '../db/schema.ts';
import { verifySessionToken } from '../lib/security.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  phone: string | null;
  role: string;
  avatarUrl: string | null;
  timezone: string;
  isActive: boolean;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  businessId?: number;
}

const WORKSPACE_SUPER_ADMIN_EMAIL = 'sanjaiycs@gmail.com';

async function resolveUserFromToken(token: string): Promise<AuthenticatedUser | null> {
  // 1. Check BookEase signed session token (email/password auth)
  if (token.startsWith('be.')) {
    const payload = verifySessionToken(token);
    if (!payload) return null;
    const found = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
    const u = found[0];
    if (!u || !u.isActive) return null;
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      name: u.name,
      phone: u.phone,
      role: u.role,
      avatarUrl: u.avatarUrl,
      timezone: u.timezone,
      isActive: u.isActive,
    };
  }

  // 2. Verify Firebase Auth ID token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    if (!email) return null;

    // Look up by uid first, or email fallback
    const byUid = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    if (byUid[0]) {
      if (!byUid[0].isActive) return null;
      return {
        id: byUid[0].id,
        uid: byUid[0].uid,
        email: byUid[0].email,
        name: byUid[0].name,
        phone: byUid[0].phone,
        role: byUid[0].role,
        avatarUrl: byUid[0].avatarUrl,
        timezone: byUid[0].timezone,
        isActive: byUid[0].isActive,
      };
    }

    const byEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (byEmail[0]) {
      if (!byEmail[0].isActive) return null;
      return {
        id: byEmail[0].id,
        uid: byEmail[0].uid,
        email: byEmail[0].email,
        name: byEmail[0].name,
        phone: byEmail[0].phone,
        role: byEmail[0].role,
        avatarUrl: byEmail[0].avatarUrl,
        timezone: byEmail[0].timezone,
        isActive: byEmail[0].isActive,
      };
    }

    // Safe concurrent upsert via onConflictDoUpdate
    const assignedRole =
      email === WORKSPACE_SUPER_ADMIN_EMAIL ? 'SUPER_ADMIN' : 'CUSTOMER';
    const inserted = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        name: decoded.name || email.split('@')[0],
        avatarUrl: decoded.picture || '',
        role: assignedRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    const u = inserted[0];
    return {
      id: u.id,
      uid: u.uid,
      email: u.email,
      name: u.name,
      phone: u.phone,
      role: u.role,
      avatarUrl: u.avatarUrl,
      timezone: u.timezone,
      isActive: u.isActive,
    };
  } catch (err) {
    console.error('Token verification failed:', err);
    return null;
  }
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const user = await resolveUserFromToken(token);
        if (user) {
          req.user = user;
        }
      } catch {
        // Ignore invalid optional auth
      }
    }
  }
  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const user = await resolveUserFromToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
  req.user = user;
  next();
};

export const requireSuperAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user || req.user.role !== 'SUPER_ADMIN') {
    return res.status(403).json({ error: 'Super Admin access required' });
  }
  next();
};

/**
 * Enforces strict multi-tenant isolation: resolves the caller's target businessId
 * and verifies membership (or SUPER_ADMIN override). Cross-tenant access returns 403.
 */
export const requireBusinessAccess = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const rawBizId =
    req.headers['x-business-id'] || req.query.businessId || req.body?.businessId;
  let targetBusinessId = rawBizId ? Number(rawBizId) : NaN;

  if (!Number.isFinite(targetBusinessId) || targetBusinessId <= 0) {
    // Resolve user's first owned/managed business
    const memberships = await db
      .select()
      .from(businessMembers)
      .where(eq(businessMembers.userId, req.user.id))
      .limit(1);

    if (memberships[0]) {
      targetBusinessId = memberships[0].businessId;
    } else if (req.user.role === 'SUPER_ADMIN') {
      const firstBiz = await db.select().from(businesses).limit(1);
      if (firstBiz[0]) {
        targetBusinessId = firstBiz[0].id;
      }
    }
  }

  if (!Number.isFinite(targetBusinessId) || targetBusinessId <= 0) {
    return res
      .status(404)
      .json({ error: 'No business workspace found. Complete business onboarding first.' });
  }

  if (req.user.role !== 'SUPER_ADMIN') {
    const membership = await db
      .select()
      .from(businessMembers)
      .where(
        and(
          eq(businessMembers.businessId, targetBusinessId),
          eq(businessMembers.userId, req.user.id)
        )
      )
      .limit(1);

    if (!membership[0]) {
      return res
        .status(403)
        .json({ error: 'Forbidden: cross-tenant business access denied.' });
    }
  }

  req.businessId = targetBusinessId;
  next();
};

/**
 * Simple in-memory sliding-window rate limiter per IP + route bucket.
 */
export function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${ip}:${req.baseUrl}${req.path}`;
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      return res
        .status(429)
        .json({ error: 'Too many requests. Please wait a moment and try again.' });
    }
    recent.push(now);
    hits.set(key, recent);
    next();
  };
}
