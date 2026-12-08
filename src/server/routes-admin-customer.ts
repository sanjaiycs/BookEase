import { Router } from 'express';
import { and, asc, desc, eq, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  appointments,
  auditLogs,
  businesses,
  payments,
  services,
  staff,
  subscriptionPlans,
  subscriptions,
  users,
} from '../db/schema.ts';
import {
  requireAuth,
  requireSuperAdmin,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  formatMinutesToTime,
  localDateTimeToUtc,
  parseTimeToMinutes,
} from '../lib/scheduling.ts';
import {
  recordAuditLog,
  runScheduledBookingMaintenance,
  sendTransactionalNotification,
} from './services.ts';

// --- Customer Portal Router ---
export const customerRouter = Router();
customerRouter.use(requireAuth);

customerRouter.get('/appointments', async (req: AuthRequest, res) => {
  try {
    const user = req.user!;
    const rows = await db
      .select({
        appt: appointments,
        businessName: businesses.name,
        businessSlug: businesses.slug,
        businessAddress: businesses.address,
        businessCity: businesses.city,
        serviceName: services.name,
        staffName: staff.name,
      })
      .from(appointments)
      .innerJoin(businesses, eq(appointments.businessId, businesses.id))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .where(
        or(
          eq(appointments.userId, user.id),
          eq(appointments.customerEmail, user.email.toLowerCase())
        )
      )
      .orderBy(desc(appointments.date), asc(appointments.startTime));

    return res.json({
      appointments: rows.map((r) => ({
        ...r.appt,
        businessName: r.businessName,
        businessSlug: r.businessSlug,
        businessAddress: r.businessAddress,
        businessCity: r.businessCity,
        serviceName: r.serviceName,
        staffName: r.staffName,
      })),
    });
  } catch (err) {
    console.error('Customer appointments error:', err);
    return res.status(500).json({ error: 'Unable to load your bookings.' });
  }
});

customerRouter.post('/appointments/:id/cancel', async (req: AuthRequest, res) => {
  try {
    const apptId = Number(req.params.id);
    const reason = String(req.body?.reason || 'Cancelled by customer').slice(0, 250);
    const user = req.user!;

    const [existing] = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.id, apptId),
          or(
            eq(appointments.userId, user.id),
            eq(appointments.customerEmail, user.email.toLowerCase())
          )
        )
      )
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Appointment not found.' });
    if (['CANCELLED', 'COMPLETED'].includes(existing.status)) {
      return res.status(400).json({ error: 'This appointment can no longer be cancelled.' });
    }

    const [updated] = await db
      .update(appointments)
      .set({ status: 'CANCELLED', cancelReason: reason, updatedAt: new Date() })
      .where(eq(appointments.id, existing.id))
      .returning();

    const [[biz], [svc], [member]] = await Promise.all([
      db.select().from(businesses).where(eq(businesses.id, existing.businessId)).limit(1),
      db.select().from(services).where(eq(services.id, existing.serviceId)).limit(1),
      db.select().from(staff).where(eq(staff.id, existing.staffId)).limit(1),
    ]);

    if (biz && svc && member) {
      await sendTransactionalNotification({
        type: 'BOOKING_CANCELLATION',
        businessId: biz.id,
        appointmentId: updated.id,
        businessName: biz.name,
        businessEmail: biz.email,
        businessPhone: biz.phone,
        accentColor: biz.accentColor,
        recipientEmail: updated.customerEmail,
        recipientName: updated.customerName,
        customerName: updated.customerName,
        serviceName: svc.name,
        staffName: member.name,
        date: updated.date,
        startTime: updated.startTime,
        endTime: updated.endTime,
        timezone: updated.timezone,
        referenceCode: updated.referenceCode,
        reason,
      });
    }

    return res.json({ appointment: updated });
  } catch (err) {
    console.error('Customer cancel error:', err);
    return res.status(500).json({ error: 'Failed to cancel appointment.' });
  }
});

customerRouter.post('/appointments/:id/reschedule', async (req: AuthRequest, res) => {
  try {
    const apptId = Number(req.params.id);
    const schema = z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please select a valid date and time.' });
    }
    const user = req.user!;

    const [existing] = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.id, apptId),
          or(
            eq(appointments.userId, user.id),
            eq(appointments.customerEmail, user.email.toLowerCase())
          )
        )
      )
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Appointment not found.' });
    if (['CANCELLED', 'COMPLETED'].includes(existing.status)) {
      return res.status(400).json({ error: 'This appointment cannot be rescheduled.' });
    }

    const [[biz], [svc], [member]] = await Promise.all([
      db.select().from(businesses).where(eq(businesses.id, existing.businessId)).limit(1),
      db.select().from(services).where(eq(services.id, existing.serviceId)).limit(1),
      db.select().from(staff).where(eq(staff.id, existing.staffId)).limit(1),
    ]);

    const newEndTime = formatMinutesToTime(
      parseTimeToMinutes(parsed.data.startTime) + existing.durationMinutes
    );
    const startAtUtc = localDateTimeToUtc(
      parsed.data.date,
      parsed.data.startTime,
      biz?.timezone || 'Asia/Kolkata'
    );
    const endAtUtc = new Date(startAtUtc.getTime() + existing.durationMinutes * 60000);

    const [updated] = await db
      .update(appointments)
      .set({
        date: parsed.data.date,
        startTime: parsed.data.startTime,
        endTime: newEndTime,
        startAtUtc,
        endAtUtc,
        updatedAt: new Date(),
      })
      .where(eq(appointments.id, existing.id))
      .returning();

    if (biz && svc && member) {
      await sendTransactionalNotification({
        type: 'APPOINTMENT_RESCHEDULED',
        businessId: biz.id,
        appointmentId: updated.id,
        businessName: biz.name,
        businessEmail: biz.email,
        businessPhone: biz.phone,
        accentColor: biz.accentColor,
        recipientEmail: updated.customerEmail,
        recipientName: updated.customerName,
        customerName: updated.customerName,
        serviceName: svc.name,
        staffName: member.name,
        date: updated.date,
        startTime: updated.startTime,
        endTime: updated.endTime,
        timezone: updated.timezone,
        referenceCode: updated.referenceCode,
      });
    }

    return res.json({ appointment: updated });
  } catch (err) {
    console.error('Customer reschedule error:', err);
    return res.status(500).json({ error: 'Failed to reschedule appointment.' });
  }
});

// --- Super Admin Router ---
export const adminRouter = Router();
adminRouter.use(requireAuth, requireSuperAdmin);

adminRouter.get('/overview', async (_req, res) => {
  try {
    const [allBusinesses, allUsers, allAppts, allSubs, allPlans, allPayments, recentAudits] =
      await Promise.all([
        db.select().from(businesses).orderBy(desc(businesses.createdAt)),
        db.select().from(users).orderBy(desc(users.createdAt)),
        db.select().from(appointments),
        db
          .select({ sub: subscriptions, plan: subscriptionPlans, businessName: businesses.name })
          .from(subscriptions)
          .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
          .innerJoin(businesses, eq(subscriptions.businessId, businesses.id)),
        db.select().from(subscriptionPlans).orderBy(asc(subscriptionPlans.sortOrder)),
        db.select().from(payments).orderBy(desc(payments.createdAt)),
        db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(25),
      ]);

    const activeBusinesses = allBusinesses.filter((b) => b.status === 'ACTIVE').length;
    const subscriptionMrr = allSubs
      .filter((s) => s.sub.status === 'ACTIVE')
      .reduce((sum, s) => sum + s.plan.priceInr, 0);
    const totalBookingVolume = allPayments
      .filter((p) => p.status === 'CAPTURED' && p.paymentMode !== 'SUBSCRIPTION')
      .reduce((sum, p) => sum + p.amountInr, 0);

    const businessesWithStats = allBusinesses.map((b) => {
      const bizAppts = allAppts.filter((a) => a.businessId === b.id);
      const bizSub = allSubs.find((s) => s.sub.businessId === b.id);
      return {
        ...b,
        totalBookings: bizAppts.length,
        planName: bizSub?.plan.name || 'Unassigned',
        subscriptionStatus: bizSub?.sub.status || 'NONE',
      };
    });

    const businessTypeBreakdown = ['Salon', 'Clinic', 'Gym', 'Consultant', 'Other'].map((type) => ({
      type,
      count: allBusinesses.filter((b) => b.businessType === type).length,
    }));

    return res.json({
      kpis: {
        totalBusinesses: allBusinesses.length,
        activeBusinesses,
        totalUsers: allUsers.length,
        totalBookings: allAppts.length,
        subscriptionMrr,
        totalBookingVolume,
      },
      businesses: businessesWithStats,
      users: allUsers.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        phone: u.phone,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt,
      })),
      plans: allPlans,
      subscriptions: allSubs.map((s) => ({
        ...s.sub,
        businessName: s.businessName,
        planName: s.plan.name,
        priceInr: s.plan.priceInr,
      })),
      payments: allPayments.slice(0, 40),
      auditLogs: recentAudits,
      businessTypeBreakdown,
    });
  } catch (err) {
    console.error('Super Admin overview error:', err);
    return res.status(500).json({ error: 'Failed to load platform analytics.' });
  }
});

adminRouter.patch('/businesses/:id/status', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED']) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status' });

    const [updated] = await db
      .update(businesses)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(businesses.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Business not found' });

    await recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      businessId: updated.id,
      action: `BUSINESS_${parsed.data.status}`,
      entityType: 'business',
      entityId: updated.id,
      details: { businessName: updated.name, status: parsed.data.status },
      ipAddress: req.ip,
    });

    return res.json({ business: updated });
  } catch (err) {
    console.error('Admin business status error:', err);
    return res.status(500).json({ error: 'Failed to update business status.' });
  }
});

adminRouter.patch('/users/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      role: z.enum(['SUPER_ADMIN', 'BUSINESS_ADMIN', 'CUSTOMER']).optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid user update' });

    const [updated] = await db
      .update(users)
      .set({
        ...(parsed.data.role !== undefined ? { role: parsed.data.role } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'User not found' });

    await recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: updated.id,
      details: parsed.data,
      ipAddress: req.ip,
    });

    return res.json({
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        isActive: updated.isActive,
      },
    });
  } catch (err) {
    console.error('Admin user update error:', err);
    return res.status(500).json({ error: 'Failed to update user.' });
  }
});

adminRouter.patch('/plans/:id', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      name: z.string().trim().min(2).max(60).optional(),
      priceInr: z.number().int().min(0).max(500000).optional(),
      maxBookingsPerMonth: z.number().int().positive().nullable().optional(),
      maxServices: z.number().int().positive().nullable().optional(),
      maxStaff: z.number().int().positive().nullable().optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid plan update' });

    const [updated] = await db
      .update(subscriptionPlans)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.priceInr !== undefined ? { priceInr: parsed.data.priceInr } : {}),
        ...(parsed.data.maxBookingsPerMonth !== undefined
          ? { maxBookingsPerMonth: parsed.data.maxBookingsPerMonth }
          : {}),
        ...(parsed.data.maxServices !== undefined ? { maxServices: parsed.data.maxServices } : {}),
        ...(parsed.data.maxStaff !== undefined ? { maxStaff: parsed.data.maxStaff } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(subscriptionPlans.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Plan not found' });

    await recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      action: 'PLAN_PRICING_UPDATED',
      entityType: 'subscription_plan',
      entityId: updated.id,
      details: { name: updated.name, priceInr: updated.priceInr },
      ipAddress: req.ip,
    });

    return res.json({ plan: updated });
  } catch (err) {
    console.error('Admin plan update error:', err);
    return res.status(500).json({ error: 'Failed to update subscription plan.' });
  }
});

adminRouter.post('/run-maintenance', async (_req, res) => {
  const result = await runScheduledBookingMaintenance();
  return res.json(result);
});
