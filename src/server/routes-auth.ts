import crypto from 'node:crypto';
import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  businessMembers,
  businesses,
  passwordResetTokens,
  users,
} from '../db/schema.ts';
import {
  createRateLimiter,
  requireAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  hashPassword,
  signSessionToken,
  verifyPassword,
} from '../lib/security.ts';
import { recordAuditLog } from './services.ts';

export const authRouter = Router();

const authRateLimit = createRateLimiter(30, 60 * 1000);

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Full name is required').max(120),
  email: z.string().trim().email('Valid email required').max(180),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  phone: z.string().trim().max(30).optional().default(''),
  role: z.enum(['CUSTOMER', 'BUSINESS_ADMIN']).optional().default('CUSTOMER'),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

async function buildSessionResponse(user: typeof users.$inferSelect) {
  const memberships = await db
    .select({
      businessId: businesses.id,
      slug: businesses.slug,
      name: businesses.name,
      businessType: businesses.businessType,
      status: businesses.status,
      onboardingCompleted: businesses.onboardingCompleted,
      memberRole: businessMembers.memberRole,
    })
    .from(businessMembers)
    .innerJoin(businesses, eq(businessMembers.businessId, businesses.id))
    .where(eq(businessMembers.userId, user.id));

  return {
    user: {
      id: user.id,
      uid: user.uid,
      email: user.email,
      name: user.name,
      phone: user.phone,
      role: user.role,
      avatarUrl: user.avatarUrl,
      timezone: user.timezone,
    },
    businesses: memberships,
  };
}

authRouter.post('/register', authRateLimit, async (req, res) => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }
    const email = parsed.data.email.toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing[0]) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const uid = `local:${crypto.randomUUID()}`;
    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        name: parsed.data.name,
        phone: parsed.data.phone,
        passwordHash: hashPassword(parsed.data.password),
        role: parsed.data.role,
      })
      .returning();

    const user = inserted[0];
    const token = signSessionToken({
      userId: user.id,
      uid: user.uid,
      email: user.email,
      role: user.role,
    });

    await recordAuditLog({
      actorUserId: user.id,
      actorEmail: user.email,
      action: 'USER_REGISTERED',
      entityType: 'user',
      entityId: user.id,
      details: { role: user.role },
      ipAddress: req.ip,
    });

    const session = await buildSessionResponse(user);
    return res.status(201).json({ token, ...session });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

authRouter.post('/login', authRateLimit, async (req, res) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid email and password.' });
    }
    const email = parsed.data.email.toLowerCase();
    const found = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const user = found[0];

    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }
    if (!user.isActive) {
      return res.status(403).json({ error: 'This account has been suspended.' });
    }

    const token = signSessionToken({
      userId: user.id,
      uid: user.uid,
      email: user.email,
      role: user.role,
    });

    const session = await buildSessionResponse(user);
    return res.json({ token, ...session });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Sign-in failed. Please try again.' });
  }
});

authRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const found = await db.select().from(users).where(eq(users.id, req.user!.id)).limit(1);
    if (!found[0]) {
      return res.status(404).json({ error: 'User not found' });
    }
    const session = await buildSessionResponse(found[0]);
    return res.json(session);
  } catch (err) {
    console.error('Auth /me error:', err);
    return res.status(500).json({ error: 'Failed to load profile' });
  }
});

authRouter.patch('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      phone: z.string().trim().max(30).optional(),
      timezone: z.string().trim().max(64).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile details' });
    }

    const updated = await db
      .update(users)
      .set({
        ...(parsed.data.name ? { name: parsed.data.name } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.timezone ? { timezone: parsed.data.timezone } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.user!.id))
      .returning();

    const session = await buildSessionResponse(updated[0]);
    return res.json(session);
  } catch (err) {
    console.error('Profile update error:', err);
    return res.status(500).json({ error: 'Failed to update profile' });
  }
});

authRouter.post('/forgot-password', authRateLimit, async (req, res) => {
  try {
    const schema = z.object({ email: z.string().trim().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    const email = parsed.data.email.toLowerCase();
    const found = await db.select().from(users).where(eq(users.email, email)).limit(1);

    let sandboxResetCode: string | undefined;
    if (found[0]) {
      const rawToken = crypto.randomBytes(16).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
      await db.insert(passwordResetTokens).values({
        userId: found[0].id,
        tokenHash,
        expiresAt,
      });
      if (!process.env.RESEND_API_KEY) {
        sandboxResetCode = rawToken;
      }
    }

    return res.json({
      message:
        'If an account exists for that email, a password reset link has been issued.',
      sandboxResetCode,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: 'Could not process password reset request.' });
  }
});

authRouter.post('/reset-password', authRateLimit, async (req, res) => {
  try {
    const schema = z.object({
      token: z.string().min(10),
      password: z.string().min(8, 'Password must be at least 8 characters').max(128),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
    }
    const tokenHash = crypto.createHash('sha256').update(parsed.data.token).digest('hex');
    const found = await db
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.tokenHash, tokenHash))
      .limit(1);

    const record = found[0];
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      return res.status(400).json({ error: 'Reset token is invalid or has expired.' });
    }

    await db
      .update(users)
      .set({ passwordHash: hashPassword(parsed.data.password), updatedAt: new Date() })
      .where(eq(users.id, record.userId));
    await db
      .update(passwordResetTokens)
      .set({ usedAt: new Date() })
      .where(eq(passwordResetTokens.id, record.id));

    return res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});
