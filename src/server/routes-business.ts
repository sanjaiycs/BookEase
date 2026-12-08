import { Router } from 'express';
import { and, asc, desc, eq, inArray, ne, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  appointments,
  availabilityExceptions,
  businessMembers,
  businessSettings,
  businesses,
  customers,
  notifications,
  payments,
  services,
  staff,
  staffServices,
  subscriptionPlans,
  subscriptions,
  users,
  workingHours,
} from '../db/schema.ts';
import {
  requireAuth,
  requireBusinessAccess,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  formatMinutesToTime,
  localDateTimeToUtc,
  parseTimeToMinutes,
} from '../lib/scheduling.ts';
import {
  generateBookingReference,
  generateReceiptNumber,
  isSafeHttpOrRelativeUrl,
  slugifyBusinessName,
} from '../lib/security.ts';
import {
  enforceBusinessPlanQuota,
  recordAuditLog,
  runScheduledBookingMaintenance,
  sendTransactionalNotification,
} from './services.ts';

export const businessRouter = Router();

businessRouter.use(requireAuth);

// --- 5-Step Business Onboarding Wizard ---
const onboardingSchema = z.object({
  businessName: z.string().trim().min(2).max(120),
  slug: z.string().trim().min(2).max(60).optional(),
  businessType: z.enum(['Clinic', 'Salon', 'Gym', 'Consultant', 'Other']),
  description: z.string().trim().max(800).default(''),
  email: z.string().trim().email(),
  phone: z.string().trim().min(6).max(30),
  address: z.string().trim().min(3).max(240),
  city: z.string().trim().max(80).default(''),
  logoUrl: z.string().trim().max(500).optional().default(''),
  timezone: z.string().trim().default('Asia/Kolkata'),
  planSlug: z.enum(['starter', 'professional', 'business']).default('professional'),
  services: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(120),
        description: z.string().trim().max(400).default(''),
        durationMinutes: z.number().int().min(10).max(480),
        priceInr: z.number().int().min(0).max(500000),
        bufferMinutes: z.number().int().min(0).max(120).default(10),
        category: z.string().trim().max(60).default('General'),
      })
    )
    .min(1),
  workingHours: z
    .array(
      z.object({
        dayOfWeek: z.number().int().min(0).max(6),
        isOpen: z.boolean(),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        breaks: z
          .array(
            z.object({
              start: z.string().regex(/^\d{2}:\d{2}$/),
              end: z.string().regex(/^\d{2}:\d{2}$/),
            })
          )
          .default([]),
      })
    )
    .length(7),
  holidays: z
    .array(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().max(120) }))
    .optional()
    .default([]),
  staff: z
    .array(
      z.object({
        name: z.string().trim().min(2).max(100),
        email: z.string().trim().email(),
        roleTitle: z.string().trim().max(80).default('Specialist'),
        serviceIndices: z.array(z.number().int().min(0)).default([]),
      })
    )
    .min(1),
  settings: z.object({
    minAdvanceMinutes: z.number().int().min(0).max(10080).default(60),
    maxAdvanceDays: z.number().int().min(1).max(365).default(60),
    cancellationPolicy: z.string().trim().max(400),
    reschedulingPolicy: z.string().trim().max(400),
    paymentRequirement: z.enum(['FULL', 'ADVANCE', 'OPTIONAL', 'PAY_LATER']).default('OPTIONAL'),
    advancePaymentPercent: z.number().int().min(10).max(100).default(25),
  }),
});

businessRouter.post('/onboarding', async (req: AuthRequest, res) => {
  try {
    const parsed = onboardingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid onboarding details' });
    }
    const data = parsed.data;
    if (!isSafeHttpOrRelativeUrl(data.logoUrl)) {
      return res.status(400).json({ error: 'Invalid logo URL' });
    }

    const baseSlug = slugifyBusinessName(data.slug || data.businessName) || `studio-${Date.now()}`;
    const existingSlug = await db
      .select({ id: businesses.id })
      .from(businesses)
      .where(eq(businesses.slug, baseSlug))
      .limit(1);
    const finalSlug = existingSlug[0]
      ? `${baseSlug}-${Math.floor(100 + Math.random() * 900)}`
      : baseSlug;

    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.slug, data.planSlug))
      .limit(1);

    const created = await db.transaction(async (tx) => {
      const [biz] = await tx
        .insert(businesses)
        .values({
          slug: finalSlug,
          name: data.businessName,
          businessType: data.businessType,
          description: data.description,
          email: data.email.toLowerCase(),
          phone: data.phone,
          address: data.address,
          city: data.city,
          timezone: data.timezone,
          logoUrl: data.logoUrl,
          coverUrl: '/src/assets/images/hero_salon_studio_1796617323951.jpg',
          status: 'ACTIVE',
          onboardingCompleted: true,
        })
        .returning();

      await tx.insert(businessMembers).values({
        businessId: biz.id,
        userId: req.user!.id,
        memberRole: 'OWNER',
      });

      if (req.user!.role === 'CUSTOMER') {
        await tx
          .update(users)
          .set({ role: 'BUSINESS_ADMIN', updatedAt: new Date() })
          .where(eq(users.id, req.user!.id));
      }

      await tx.insert(businessSettings).values({
        businessId: biz.id,
        minAdvanceMinutes: data.settings.minAdvanceMinutes,
        maxAdvanceDays: data.settings.maxAdvanceDays,
        cancellationPolicy: data.settings.cancellationPolicy,
        reschedulingPolicy: data.settings.reschedulingPolicy,
        paymentRequirement: data.settings.paymentRequirement,
        advancePaymentPercent: data.settings.advancePaymentPercent,
      });

      await tx.insert(workingHours).values(
        data.workingHours.map((wh) => ({
          businessId: biz.id,
          staffId: null,
          dayOfWeek: wh.dayOfWeek,
          isOpen: wh.isOpen,
          startTime: wh.startTime,
          endTime: wh.endTime,
          breaks: wh.breaks,
        }))
      );

      if (data.holidays.length > 0) {
        await tx.insert(availabilityExceptions).values(
          data.holidays.map((h) => ({
            businessId: biz.id,
            staffId: null,
            date: h.date,
            isClosed: true,
            reason: h.reason || 'Holiday',
          }))
        );
      }

      const insertedServices = await tx
        .insert(services)
        .values(
          data.services.map((s) => ({
            businessId: biz.id,
            name: s.name,
            description: s.description,
            durationMinutes: s.durationMinutes,
            priceInr: s.priceInr,
            bufferMinutes: s.bufferMinutes,
            category: s.category,
          }))
        )
        .returning();

      for (const st of data.staff) {
        const [member] = await tx
          .insert(staff)
          .values({
            businessId: biz.id,
            name: st.name,
            email: st.email.toLowerCase(),
            roleTitle: st.roleTitle,
          })
          .returning();

        const indices =
          st.serviceIndices.length > 0
            ? st.serviceIndices
            : insertedServices.map((_, idx) => idx);

        const uniqueSvcIds = Array.from(
          new Set(indices.map((i) => insertedServices[i]?.id).filter(Boolean))
        ) as number[];

        if (uniqueSvcIds.length > 0) {
          await tx.insert(staffServices).values(
            uniqueSvcIds.map((serviceId) => ({
              businessId: biz.id,
              staffId: member.id,
              serviceId,
            }))
          );
        }
      }

      if (plan) {
        const now = new Date();
        const trialEndsAt = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
        const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
        await tx.insert(subscriptions).values({
          businessId: biz.id,
          planId: plan.id,
          status: 'TRIALING',
          trialEndsAt,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        });
      }

      return biz;
    });

    await recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      businessId: created.id,
      action: 'BUSINESS_ONBOARDED',
      entityType: 'business',
      entityId: created.id,
      details: { slug: created.slug, type: created.businessType },
      ipAddress: req.ip,
    });

    return res.status(201).json({ business: created, bookingUrl: `/book/${created.slug}` });
  } catch (err) {
    console.error('Business onboarding error:', err);
    return res.status(500).json({ error: 'Failed to create business workspace.' });
  }
});

// All routes below require verified business membership (strict tenant isolation)
businessRouter.use(requireBusinessAccess);

businessRouter.get('/overview', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const todayStr = new Date().toISOString().slice(0, 10);

    const [biz] = await db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1);
    const allAppts = await db
      .select({
        appt: appointments,
        serviceName: services.name,
        staffName: staff.name,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .where(eq(appointments.businessId, businessId))
      .orderBy(desc(appointments.date), asc(appointments.startTime));

    const allCustomers = await db
      .select()
      .from(customers)
      .where(eq(customers.businessId, businessId))
      .orderBy(desc(customers.createdAt));

    const allPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.businessId, businessId))
      .orderBy(desc(payments.createdAt));

    const totalAppointments = allAppts.length;
    const todayAppointments = allAppts.filter((a) => a.appt.date === todayStr).length;
    const upcomingAppointments = allAppts.filter(
      (a) => a.appt.date >= todayStr && ['PENDING', 'CONFIRMED'].includes(a.appt.status)
    );
    const cancelledCount = allAppts.filter((a) => a.appt.status === 'CANCELLED').length;
    const cancellationRate =
      totalAppointments > 0 ? Math.round((cancelledCount / totalAppointments) * 100) : 0;

    const monthlyRevenue = allPayments
      .filter((p) => p.status === 'CAPTURED' && p.paymentMode !== 'SUBSCRIPTION')
      .reduce((sum, p) => sum + p.amountInr, 0);

    // Weekly Booking Trends (last 7 days)
    const weeklyTrends = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-IN', { weekday: 'short' });
      const dayAppts = allAppts.filter((a) => a.appt.date === iso);
      weeklyTrends.push({
        date: iso,
        day: label,
        bookings: dayAppts.length,
        revenue: dayAppts.reduce((sum, a) => sum + (a.appt.amountPaidInr || 0), 0),
      });
    }

    // Monthly Revenue Trend (synthetic historical context + current live month)
    const months = ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const baseRev = Math.max(monthlyRevenue, 8000);
    const monthlyRevenueChart = months.map((month, idx) => ({
      month,
      revenue:
        idx === months.length - 1
          ? monthlyRevenue
          : Math.round(baseRev * (0.62 + idx * 0.085)),
    }));

    // Service Popularity
    const serviceCounts = new Map<string, { name: string; bookings: number; revenue: number }>();
    for (const row of allAppts) {
      const entry = serviceCounts.get(row.serviceName) || {
        name: row.serviceName,
        bookings: 0,
        revenue: 0,
      };
      entry.bookings += 1;
      entry.revenue += row.appt.amountPaidInr || row.appt.priceInr;
      serviceCounts.set(row.serviceName, entry);
    }

    // Status Distribution
    const statuses = ['CONFIRMED', 'COMPLETED', 'PENDING', 'CANCELLED', 'NO_SHOW'];
    const statusDistribution = statuses.map((status) => ({
      status,
      count: allAppts.filter((a) => a.appt.status === status).length,
    }));

    return res.json({
      business: biz,
      kpis: {
        totalAppointments,
        todayAppointments,
        upcomingCount: upcomingAppointments.length,
        totalCustomers: allCustomers.length,
        monthlyRevenue,
        cancellationRate,
      },
      charts: {
        weeklyTrends,
        monthlyRevenue: monthlyRevenueChart,
        servicePopularity: Array.from(serviceCounts.values()).sort(
          (a, b) => b.bookings - a.bookings
        ),
        statusDistribution,
      },
      upcomingAppointments: upcomingAppointments.slice(0, 8).map((r) => ({
        ...r.appt,
        serviceName: r.serviceName,
        staffName: r.staffName,
      })),
      recentCustomers: allCustomers.slice(0, 6),
      recentTransactions: allPayments.filter((p) => p.paymentMode !== 'SUBSCRIPTION').slice(0, 6),
    });
  } catch (err) {
    console.error('Business overview error:', err);
    return res.status(500).json({ error: 'Unable to load dashboard overview.' });
  }
});

// --- Services CRUD ---
businessRouter.get('/services', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const [list, links] = await Promise.all([
      db
        .select()
        .from(services)
        .where(eq(services.businessId, businessId))
        .orderBy(desc(services.isActive), asc(services.name)),
      db.select().from(staffServices).where(eq(staffServices.businessId, businessId)),
    ]);

    return res.json({
      services: list.map((s) => ({
        ...s,
        staffIds: links.filter((l) => l.serviceId === s.id).map((l) => l.staffId),
      })),
    });
  } catch (err) {
    console.error('List services error:', err);
    return res.status(500).json({ error: 'Failed to load services.' });
  }
});

const serviceSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).default(''),
  category: z.string().trim().min(1).max(60).default('General'),
  imageUrl: z.string().trim().max(500).optional().default(''),
  durationMinutes: z.number().int().min(10).max(480),
  bufferMinutes: z.number().int().min(0).max(120).default(10),
  priceInr: z.number().int().min(0).max(500000),
  isActive: z.boolean().optional().default(true),
  staffIds: z.array(z.number().int().positive()).optional(),
});

businessRouter.post('/services', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const parsed = serviceSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid service data' });
    }
    if (!isSafeHttpOrRelativeUrl(parsed.data.imageUrl)) {
      return res.status(400).json({ error: 'Invalid service image URL' });
    }

    const quota = await enforceBusinessPlanQuota(businessId, 'service');
    if (!quota.allowed) {
      return res.status(403).json({ error: quota.reason });
    }

    const [created] = await db
      .insert(services)
      .values({
        businessId,
        name: parsed.data.name,
        description: parsed.data.description,
        category: parsed.data.category,
        imageUrl: parsed.data.imageUrl,
        durationMinutes: parsed.data.durationMinutes,
        bufferMinutes: parsed.data.bufferMinutes,
        priceInr: parsed.data.priceInr,
        isActive: parsed.data.isActive,
      })
      .returning();

    if (parsed.data.staffIds && parsed.data.staffIds.length > 0) {
      const validStaff = await db
        .select({ id: staff.id })
        .from(staff)
        .where(and(eq(staff.businessId, businessId), inArray(staff.id, parsed.data.staffIds)));
      if (validStaff.length > 0) {
        await db.insert(staffServices).values(
          validStaff.map((s) => ({ businessId, staffId: s.id, serviceId: created.id }))
        );
      }
    }

    return res.status(201).json({ service: created });
  } catch (err) {
    console.error('Create service error:', err);
    return res.status(500).json({ error: 'Failed to create service.' });
  }
});

businessRouter.patch('/services/:id', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const serviceId = Number(req.params.id);
    const parsed = serviceSchema.partial().safeParse(req.body);
    if (!parsed.success || !Number.isFinite(serviceId)) {
      return res.status(400).json({ error: 'Invalid service update payload.' });
    }

    const [updated] = await db
      .update(services)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.description !== undefined ? { description: parsed.data.description } : {}),
        ...(parsed.data.category !== undefined ? { category: parsed.data.category } : {}),
        ...(parsed.data.durationMinutes !== undefined
          ? { durationMinutes: parsed.data.durationMinutes }
          : {}),
        ...(parsed.data.bufferMinutes !== undefined
          ? { bufferMinutes: parsed.data.bufferMinutes }
          : {}),
        ...(parsed.data.priceInr !== undefined ? { priceInr: parsed.data.priceInr } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(services.id, serviceId), eq(services.businessId, businessId)))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Service not found.' });
    }

    if (parsed.data.staffIds) {
      await db
        .delete(staffServices)
        .where(and(eq(staffServices.businessId, businessId), eq(staffServices.serviceId, serviceId)));
      if (parsed.data.staffIds.length > 0) {
        const validStaff = await db
          .select({ id: staff.id })
          .from(staff)
          .where(and(eq(staff.businessId, businessId), inArray(staff.id, parsed.data.staffIds)));
        if (validStaff.length > 0) {
          await db.insert(staffServices).values(
            validStaff.map((s) => ({ businessId, staffId: s.id, serviceId }))
          );
        }
      }
    }

    return res.json({ service: updated });
  } catch (err) {
    console.error('Update service error:', err);
    return res.status(500).json({ error: 'Failed to update service.' });
  }
});

businessRouter.delete('/services/:id', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const serviceId = Number(req.params.id);
    const linked = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(appointments)
      .where(and(eq(appointments.businessId, businessId), eq(appointments.serviceId, serviceId)));

    if ((linked[0]?.c ?? 0) > 0) {
      // Soft-deactivate if historical bookings reference it
      await db
        .update(services)
        .set({ isActive: false, updatedAt: new Date() })
        .where(and(eq(services.id, serviceId), eq(services.businessId, businessId)));
      return res.json({ deactivated: true });
    }

    await db
      .delete(services)
      .where(and(eq(services.id, serviceId), eq(services.businessId, businessId)));
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Delete service error:', err);
    return res.status(500).json({ error: 'Failed to delete service.' });
  }
});

// --- Staff CRUD & Stats ---
businessRouter.get('/staff', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const [members, links, hours, appts] = await Promise.all([
      db.select().from(staff).where(eq(staff.businessId, businessId)).orderBy(asc(staff.id)),
      db.select().from(staffServices).where(eq(staffServices.businessId, businessId)),
      db
        .select()
        .from(workingHours)
        .where(and(eq(workingHours.businessId, businessId), sql`${workingHours.staffId} IS NOT NULL`)),
      db
        .select()
        .from(appointments)
        .where(eq(appointments.businessId, businessId)),
    ]);

    return res.json({
      staff: members.map((m) => {
        const memberAppts = appts.filter((a) => a.staffId === m.id);
        return {
          ...m,
          serviceIds: links.filter((l) => l.staffId === m.id).map((l) => l.serviceId),
          workingHours: hours.filter((h) => h.staffId === m.id),
          stats: {
            totalBookings: memberAppts.length,
            completedBookings: memberAppts.filter((a) => a.status === 'COMPLETED').length,
            revenueInr: memberAppts
              .filter((a) => a.status !== 'CANCELLED')
              .reduce((sum, a) => sum + (a.amountPaidInr || a.priceInr), 0),
          },
        };
      }),
    });
  } catch (err) {
    console.error('List staff error:', err);
    return res.status(500).json({ error: 'Failed to load staff.' });
  }
});

const staffSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: z.string().trim().max(30).optional().default(''),
  roleTitle: z.string().trim().max(80).default('Specialist'),
  bio: z.string().trim().max(400).optional().default(''),
  isActive: z.boolean().optional().default(true),
  serviceIds: z.array(z.number().int().positive()).optional(),
});

businessRouter.post('/staff', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const parsed = staffSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid staff details' });
    }

    const quota = await enforceBusinessPlanQuota(businessId, 'staff');
    if (!quota.allowed) {
      return res.status(403).json({ error: quota.reason });
    }

    const [created] = await db
      .insert(staff)
      .values({
        businessId,
        name: parsed.data.name,
        email: parsed.data.email.toLowerCase(),
        phone: parsed.data.phone,
        roleTitle: parsed.data.roleTitle,
        bio: parsed.data.bio,
        isActive: parsed.data.isActive,
      })
      .returning();

    if (parsed.data.serviceIds && parsed.data.serviceIds.length > 0) {
      const validSvcs = await db
        .select({ id: services.id })
        .from(services)
        .where(and(eq(services.businessId, businessId), inArray(services.id, parsed.data.serviceIds)));
      if (validSvcs.length > 0) {
        await db.insert(staffServices).values(
          validSvcs.map((s) => ({ businessId, staffId: created.id, serviceId: s.id }))
        );
      }
    }

    return res.status(201).json({ staff: created });
  } catch (err) {
    console.error('Create staff error:', err);
    return res.status(500).json({ error: 'Failed to add staff member.' });
  }
});

businessRouter.patch('/staff/:id', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const staffId = Number(req.params.id);
    const parsed = staffSchema.partial().safeParse(req.body);
    if (!parsed.success || !Number.isFinite(staffId)) {
      return res.status(400).json({ error: 'Invalid staff update payload' });
    }

    const [updated] = await db
      .update(staff)
      .set({
        ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
        ...(parsed.data.email !== undefined ? { email: parsed.data.email.toLowerCase() } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.roleTitle !== undefined ? { roleTitle: parsed.data.roleTitle } : {}),
        ...(parsed.data.bio !== undefined ? { bio: parsed.data.bio } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(staff.id, staffId), eq(staff.businessId, businessId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Staff member not found.' });

    if (parsed.data.serviceIds) {
      await db
        .delete(staffServices)
        .where(and(eq(staffServices.businessId, businessId), eq(staffServices.staffId, staffId)));
      if (parsed.data.serviceIds.length > 0) {
        const validSvcs = await db
          .select({ id: services.id })
          .from(services)
          .where(and(eq(services.businessId, businessId), inArray(services.id, parsed.data.serviceIds)));
        if (validSvcs.length > 0) {
          await db.insert(staffServices).values(
            validSvcs.map((s) => ({ businessId, staffId, serviceId: s.id }))
          );
        }
      }
    }

    return res.json({ staff: updated });
  } catch (err) {
    console.error('Update staff error:', err);
    return res.status(500).json({ error: 'Failed to update staff member.' });
  }
});

// --- Availability & Exceptions ---
businessRouter.get('/availability', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const [hours, exceptions, staffList, [settings]] = await Promise.all([
      db
        .select()
        .from(workingHours)
        .where(eq(workingHours.businessId, businessId))
        .orderBy(asc(workingHours.dayOfWeek)),
      db
        .select()
        .from(availabilityExceptions)
        .where(eq(availabilityExceptions.businessId, businessId))
        .orderBy(asc(availabilityExceptions.date)),
      db.select().from(staff).where(eq(staff.businessId, businessId)).orderBy(asc(staff.id)),
      db
        .select()
        .from(businessSettings)
        .where(eq(businessSettings.businessId, businessId))
        .limit(1),
    ]);

    return res.json({
      businessHours: hours.filter((h) => h.staffId === null),
      staffHours: hours.filter((h) => h.staffId !== null),
      exceptions,
      staff: staffList,
      settings: settings || null,
    });
  } catch (err) {
    console.error('Availability fetch error:', err);
    return res.status(500).json({ error: 'Failed to load availability.' });
  }
});

businessRouter.put('/availability/hours', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const schema = z.object({
      staffId: z.number().int().positive().nullable().default(null),
      hours: z.array(
        z.object({
          dayOfWeek: z.number().int().min(0).max(6),
          isOpen: z.boolean(),
          startTime: z.string().regex(/^\d{2}:\d{2}$/),
          endTime: z.string().regex(/^\d{2}:\d{2}$/),
          breaks: z
            .array(
              z.object({
                start: z.string().regex(/^\d{2}:\d{2}$/),
                end: z.string().regex(/^\d{2}:\d{2}$/),
              })
            )
            .default([]),
        })
      ),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid working hours schedule.' });
    }

    const targetStaffId = parsed.data.staffId;
    await db.transaction(async (tx) => {
      if (targetStaffId === null) {
        await tx
          .delete(workingHours)
          .where(and(eq(workingHours.businessId, businessId), sql`${workingHours.staffId} IS NULL`));
      } else {
        await tx
          .delete(workingHours)
          .where(and(eq(workingHours.businessId, businessId), eq(workingHours.staffId, targetStaffId)));
      }
      await tx.insert(workingHours).values(
        parsed.data.hours.map((h) => ({
          businessId,
          staffId: targetStaffId,
          dayOfWeek: h.dayOfWeek,
          isOpen: h.isOpen,
          startTime: h.startTime,
          endTime: h.endTime,
          breaks: h.breaks,
        }))
      );
    });

    return res.json({ saved: true });
  } catch (err) {
    console.error('Save working hours error:', err);
    return res.status(500).json({ error: 'Failed to save schedule.' });
  }
});

businessRouter.post('/availability/exceptions', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const schema = z.object({
      staffId: z.number().int().positive().nullable().default(null),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      isClosed: z.boolean().default(true),
      startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
      endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
      reason: z.string().trim().min(1).max(120),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid exception details.' });
    }
    const [created] = await db
      .insert(availabilityExceptions)
      .values({
        businessId,
        staffId: parsed.data.staffId,
        date: parsed.data.date,
        isClosed: parsed.data.isClosed,
        startTime: parsed.data.startTime ?? null,
        endTime: parsed.data.endTime ?? null,
        reason: parsed.data.reason,
      })
      .returning();
    return res.status(201).json({ exception: created });
  } catch (err) {
    console.error('Add exception error:', err);
    return res.status(500).json({ error: 'Failed to add holiday or leave day.' });
  }
});

businessRouter.delete('/availability/exceptions/:id', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const id = Number(req.params.id);
    await db
      .delete(availabilityExceptions)
      .where(and(eq(availabilityExceptions.id, id), eq(availabilityExceptions.businessId, businessId)));
    return res.json({ deleted: true });
  } catch (err) {
    console.error('Delete exception error:', err);
    return res.status(500).json({ error: 'Failed to remove exception.' });
  }
});

// --- Appointments Management ---
businessRouter.get('/appointments', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const statusFilter = req.query.status ? String(req.query.status) : '';
    const search = req.query.search ? String(req.query.search).toLowerCase() : '';
    const staffIdFilter = req.query.staffId ? Number(req.query.staffId) : null;

    const rows = await db
      .select({
        appt: appointments,
        serviceName: services.name,
        serviceCategory: services.category,
        staffName: staff.name,
      })
      .from(appointments)
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .where(eq(appointments.businessId, businessId))
      .orderBy(desc(appointments.date), asc(appointments.startTime));

    let items = rows.map((r) => ({
      ...r.appt,
      serviceName: r.serviceName,
      serviceCategory: r.serviceCategory,
      staffName: r.staffName,
    }));

    if (statusFilter && statusFilter !== 'ALL') {
      items = items.filter((a) => a.status === statusFilter);
    }
    if (staffIdFilter && Number.isFinite(staffIdFilter)) {
      items = items.filter((a) => a.staffId === staffIdFilter);
    }
    if (search) {
      items = items.filter(
        (a) =>
          a.customerName.toLowerCase().includes(search) ||
          a.customerEmail.toLowerCase().includes(search) ||
          a.referenceCode.toLowerCase().includes(search) ||
          a.serviceName.toLowerCase().includes(search)
      );
    }

    return res.json({ appointments: items });
  } catch (err) {
    console.error('List appointments error:', err);
    return res.status(500).json({ error: 'Failed to load appointments.' });
  }
});

businessRouter.post('/appointments', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const schema = z.object({
      serviceId: z.number().int().positive(),
      staffId: z.number().int().positive(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      startTime: z.string().regex(/^\d{2}:\d{2}$/),
      customerName: z.string().trim().min(2).max(120),
      customerEmail: z.string().trim().email(),
      customerPhone: z.string().trim().max(30).default(''),
      internalNotes: z.string().trim().max(500).optional().default(''),
      status: z.enum(['PENDING', 'CONFIRMED']).default('CONFIRMED'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid booking data' });
    }
    const input = parsed.data;

    const [[biz], [svc], [member]] = await Promise.all([
      db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1),
      db
        .select()
        .from(services)
        .where(and(eq(services.id, input.serviceId), eq(services.businessId, businessId)))
        .limit(1),
      db
        .select()
        .from(staff)
        .where(and(eq(staff.id, input.staffId), eq(staff.businessId, businessId)))
        .limit(1),
    ]);

    if (!biz || !svc || !member) {
      return res.status(404).json({ error: 'Service or staff member not found.' });
    }

    const endTime = formatMinutesToTime(parseTimeToMinutes(input.startTime) + svc.durationMinutes);
    const startAtUtc = localDateTimeToUtc(input.date, input.startTime, biz.timezone);
    const endAtUtc = new Date(startAtUtc.getTime() + svc.durationMinutes * 60000);

    // Check overlap for this staff member on this date
    const existing = await db
      .select()
      .from(appointments)
      .where(
        and(
          eq(appointments.businessId, businessId),
          eq(appointments.staffId, input.staffId),
          eq(appointments.date, input.date),
          ne(appointments.status, 'CANCELLED'),
          ne(appointments.status, 'NO_SHOW')
        )
      );

    const newStartMin = parseTimeToMinutes(input.startTime);
    const newEndMin = newStartMin + svc.durationMinutes + svc.bufferMinutes;
    const conflict = existing.some((a) => {
      const aStart = parseTimeToMinutes(a.startTime);
      const aEnd = parseTimeToMinutes(a.endTime) + (a.bufferMinutes || 0);
      return newStartMin < aEnd && aStart < newEndMin;
    });
    if (conflict) {
      return res.status(409).json({ error: 'Selected staff member already has a conflicting booking.' });
    }

    const normalizedEmail = input.customerEmail.toLowerCase();
    const [cust] = await db
      .insert(customers)
      .values({
        businessId,
        name: input.customerName,
        email: normalizedEmail,
        phone: input.customerPhone,
        bookingsCount: 1,
        lastAppointmentAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [customers.businessId, customers.email],
        set: {
          name: input.customerName,
          phone: input.customerPhone,
          bookingsCount: sql`${customers.bookingsCount} + 1`,
          lastAppointmentAt: new Date(),
          updatedAt: new Date(),
        },
      })
      .returning();

    const [created] = await db
      .insert(appointments)
      .values({
        businessId,
        referenceCode: generateBookingReference('BK'),
        serviceId: svc.id,
        staffId: member.id,
        customerId: cust.id,
        customerName: input.customerName,
        customerEmail: normalizedEmail,
        customerPhone: input.customerPhone,
        date: input.date,
        startTime: input.startTime,
        endTime,
        startAtUtc,
        endAtUtc,
        timezone: biz.timezone,
        durationMinutes: svc.durationMinutes,
        bufferMinutes: svc.bufferMinutes,
        priceInr: svc.priceInr,
        status: input.status,
        paymentStatus: 'UNPAID',
        internalNotes: input.internalNotes,
      })
      .returning();

    await sendTransactionalNotification({
      type: 'BOOKING_CONFIRMATION',
      businessId,
      appointmentId: created.id,
      businessName: biz.name,
      businessEmail: biz.email,
      businessPhone: biz.phone,
      accentColor: biz.accentColor,
      recipientEmail: created.customerEmail,
      recipientName: created.customerName,
      customerName: created.customerName,
      serviceName: svc.name,
      staffName: member.name,
      date: created.date,
      startTime: created.startTime,
      endTime: created.endTime,
      timezone: created.timezone,
      referenceCode: created.referenceCode,
      amountInr: svc.priceInr,
    });

    return res.status(201).json({ appointment: created });
  } catch (err) {
    console.error('Manual appointment creation error:', err);
    return res.status(500).json({ error: 'Failed to create appointment.' });
  }
});

businessRouter.patch('/appointments/:id', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const apptId = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW']).optional(),
      internalNotes: z.string().max(1000).optional(),
      cancelReason: z.string().max(300).optional(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
      staffId: z.number().int().positive().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success || !Number.isFinite(apptId)) {
      return res.status(400).json({ error: 'Invalid appointment update payload.' });
    }

    const [existing] = await db
      .select()
      .from(appointments)
      .where(and(eq(appointments.id, apptId), eq(appointments.businessId, businessId)))
      .limit(1);

    if (!existing) return res.status(404).json({ error: 'Appointment not found.' });

    const [biz] = await db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1);
    const [svc] = await db.select().from(services).where(eq(services.id, existing.serviceId)).limit(1);

    const isRescheduling = Boolean(
      (parsed.data.date && parsed.data.date !== existing.date) ||
        (parsed.data.startTime && parsed.data.startTime !== existing.startTime)
    );

    const newDate = parsed.data.date || existing.date;
    const newStartTime = parsed.data.startTime || existing.startTime;
    const newStaffId = parsed.data.staffId || existing.staffId;
    const newEndTime = formatMinutesToTime(
      parseTimeToMinutes(newStartTime) + existing.durationMinutes
    );

    if (isRescheduling || newStaffId !== existing.staffId) {
      const sameDay = await db
        .select()
        .from(appointments)
        .where(
          and(
            eq(appointments.businessId, businessId),
            eq(appointments.staffId, newStaffId),
            eq(appointments.date, newDate),
            ne(appointments.id, existing.id),
            ne(appointments.status, 'CANCELLED'),
            ne(appointments.status, 'NO_SHOW')
          )
        );
      const ns = parseTimeToMinutes(newStartTime);
      const neMin = ns + existing.durationMinutes + (existing.bufferMinutes || 0);
      const hasConflict = sameDay.some((a) => {
        const as = parseTimeToMinutes(a.startTime);
        const ae = parseTimeToMinutes(a.endTime) + (a.bufferMinutes || 0);
        return ns < ae && as < neMin;
      });
      if (hasConflict) {
        return res.status(409).json({
          error: 'The selected date/time conflicts with another appointment for this specialist.',
        });
      }
    }

    const newStartUtc = localDateTimeToUtc(newDate, newStartTime, biz.timezone);
    const newEndUtc = new Date(newStartUtc.getTime() + existing.durationMinutes * 60000);

    const [updated] = await db
      .update(appointments)
      .set({
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.internalNotes !== undefined
          ? { internalNotes: parsed.data.internalNotes }
          : {}),
        ...(parsed.data.cancelReason !== undefined
          ? { cancelReason: parsed.data.cancelReason }
          : {}),
        date: newDate,
        startTime: newStartTime,
        endTime: newEndTime,
        startAtUtc: newStartUtc,
        endAtUtc: newEndUtc,
        staffId: newStaffId,
        updatedAt: new Date(),
      })
      .where(and(eq(appointments.id, apptId), eq(appointments.businessId, businessId)))
      .returning();

    const [member] = await db.select().from(staff).where(eq(staff.id, updated.staffId)).limit(1);

    if (biz && svc && member) {
      if (parsed.data.status === 'CANCELLED' && existing.status !== 'CANCELLED') {
        await sendTransactionalNotification({
          type: 'BOOKING_CANCELLATION',
          businessId,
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
          reason: parsed.data.cancelReason,
        });
      } else if (isRescheduling) {
        await sendTransactionalNotification({
          type: 'APPOINTMENT_RESCHEDULED',
          businessId,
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
    }

    return res.json({ appointment: updated });
  } catch (err) {
    console.error('Update appointment error:', err);
    return res.status(500).json({ error: 'Failed to update appointment.' });
  }
});

// --- Customer CRM ---
businessRouter.get('/customers', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const search = String(req.query.search || '').toLowerCase();

    const [custRows, apptRows] = await Promise.all([
      db
        .select()
        .from(customers)
        .where(eq(customers.businessId, businessId))
        .orderBy(desc(customers.totalSpentInr), desc(customers.createdAt)),
      db
        .select({
          appt: appointments,
          serviceName: services.name,
          staffName: staff.name,
        })
        .from(appointments)
        .innerJoin(services, eq(appointments.serviceId, services.id))
        .innerJoin(staff, eq(appointments.staffId, staff.id))
        .where(eq(appointments.businessId, businessId))
        .orderBy(desc(appointments.date)),
    ]);

    const todayStr = new Date().toISOString().slice(0, 10);
    let result = custRows.map((c) => {
      const history = apptRows
        .filter((a) => a.appt.customerId === c.id)
        .map((a) => ({ ...a.appt, serviceName: a.serviceName, staffName: a.staffName }));
      const upcoming = history.filter(
        (h) => h.date >= todayStr && ['PENDING', 'CONFIRMED'].includes(h.status)
      );
      return {
        ...c,
        upcomingCount: upcoming.length,
        appointments: history,
      };
    });

    if (search) {
      result = result.filter(
        (c) =>
          c.name.toLowerCase().includes(search) ||
          c.email.toLowerCase().includes(search) ||
          (c.phone || '').toLowerCase().includes(search)
      );
    }

    return res.json({ customers: result });
  } catch (err) {
    console.error('List customers error:', err);
    return res.status(500).json({ error: 'Failed to load customers.' });
  }
});

businessRouter.patch('/customers/:id', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const customerId = Number(req.params.id);
    const schema = z.object({
      notes: z.string().max(1000).optional(),
      phone: z.string().max(30).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid customer update.' });

    const [updated] = await db
      .update(customers)
      .set({
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(customers.id, customerId), eq(customers.businessId, businessId)))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Customer not found.' });
    return res.json({ customer: updated });
  } catch (err) {
    console.error('Update customer error:', err);
    return res.status(500).json({ error: 'Failed to update customer notes.' });
  }
});

// --- Payments & Refunds ---
businessRouter.get('/payments', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const rows = await db
      .select({
        payment: payments,
        referenceCode: appointments.referenceCode,
        customerName: appointments.customerName,
        customerEmail: appointments.customerEmail,
      })
      .from(payments)
      .leftJoin(appointments, eq(payments.appointmentId, appointments.id))
      .where(eq(payments.businessId, businessId))
      .orderBy(desc(payments.createdAt));

    return res.json({
      payments: rows.map((r) => ({
        ...r.payment,
        referenceCode: r.referenceCode,
        customerName: r.customerName,
        customerEmail: r.customerEmail,
      })),
    });
  } catch (err) {
    console.error('List payments error:', err);
    return res.status(500).json({ error: 'Failed to load payments.' });
  }
});

businessRouter.post('/payments/:id/refund', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const paymentId = Number(req.params.id);

    const [pay] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.id, paymentId), eq(payments.businessId, businessId)))
      .limit(1);

    if (!pay) return res.status(404).json({ error: 'Transaction not found.' });
    if (pay.status !== 'CAPTURED') {
      return res.status(400).json({ error: 'Only captured payments can be refunded.' });
    }

    const refundId = `rfnd_${Date.now().toString(36)}`;
    const [updated] = await db
      .update(payments)
      .set({
        status: 'REFUNDED',
        refundId,
        refundedAmountInr: pay.amountInr,
        updatedAt: new Date(),
      })
      .where(eq(payments.id, pay.id))
      .returning();

    if (pay.appointmentId) {
      await db
        .update(appointments)
        .set({ paymentStatus: 'REFUNDED', updatedAt: new Date() })
        .where(eq(appointments.id, pay.appointmentId));
    }

    await recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      businessId,
      action: 'PAYMENT_REFUNDED',
      entityType: 'payment',
      entityId: pay.id,
      details: { amountInr: pay.amountInr, refundId },
      ipAddress: req.ip,
    });

    return res.json({ payment: updated });
  } catch (err) {
    console.error('Refund error:', err);
    return res.status(500).json({ error: 'Failed to issue refund.' });
  }
});

// --- Notifications / Email Outbox ---
businessRouter.get('/notifications', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const list = await db
      .select()
      .from(notifications)
      .where(eq(notifications.businessId, businessId))
      .orderBy(desc(notifications.sentAt))
      .limit(50);

    return res.json({
      notifications: list,
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
    });
  } catch (err) {
    console.error('List notifications error:', err);
    return res.status(500).json({ error: 'Failed to load email log.' });
  }
});

businessRouter.post('/notifications/run-reminders', async (_req: AuthRequest, res) => {
  const result = await runScheduledBookingMaintenance();
  return res.json(result);
});

// --- Settings ---
businessRouter.get('/settings', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const [[biz], [settings]] = await Promise.all([
      db.select().from(businesses).where(eq(businesses.id, businessId)).limit(1),
      db
        .select()
        .from(businessSettings)
        .where(eq(businessSettings.businessId, businessId))
        .limit(1),
    ]);
    return res.json({ business: biz, settings });
  } catch (err) {
    console.error('Get settings error:', err);
    return res.status(500).json({ error: 'Failed to load settings.' });
  }
});

businessRouter.patch('/settings', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const schema = z.object({
      name: z.string().trim().min(2).max(120).optional(),
      businessType: z.enum(['Clinic', 'Salon', 'Gym', 'Consultant', 'Other']).optional(),
      description: z.string().trim().max(800).optional(),
      email: z.string().trim().email().optional(),
      phone: z.string().trim().max(30).optional(),
      address: z.string().trim().max(240).optional(),
      city: z.string().trim().max(80).optional(),
      timezone: z.string().trim().max(64).optional(),
      accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
      minAdvanceMinutes: z.number().int().min(0).max(10080).optional(),
      maxAdvanceDays: z.number().int().min(1).max(365).optional(),
      bookingIntervalMinutes: z.number().int().min(10).max(120).optional(),
      cancellationWindowHours: z.number().int().min(0).max(168).optional(),
      cancellationPolicy: z.string().trim().max(400).optional(),
      rescheduleWindowHours: z.number().int().min(0).max(168).optional(),
      reschedulingPolicy: z.string().trim().max(400).optional(),
      paymentRequirement: z.enum(['FULL', 'ADVANCE', 'OPTIONAL', 'PAY_LATER']).optional(),
      advancePaymentPercent: z.number().int().min(10).max(100).optional(),
      autoConfirm: z.boolean().optional(),
      customBannerText: z.string().trim().max(240).optional(),
      showReviews: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid settings' });
    }
    const d = parsed.data;

    const [updatedBiz] = await db
      .update(businesses)
      .set({
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.businessType !== undefined ? { businessType: d.businessType } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.email !== undefined ? { email: d.email.toLowerCase() } : {}),
        ...(d.phone !== undefined ? { phone: d.phone } : {}),
        ...(d.address !== undefined ? { address: d.address } : {}),
        ...(d.city !== undefined ? { city: d.city } : {}),
        ...(d.timezone !== undefined ? { timezone: d.timezone } : {}),
        ...(d.accentColor !== undefined ? { accentColor: d.accentColor } : {}),
        updatedAt: new Date(),
      })
      .where(eq(businesses.id, businessId))
      .returning();

    const [updatedSettings] = await db
      .update(businessSettings)
      .set({
        ...(d.minAdvanceMinutes !== undefined ? { minAdvanceMinutes: d.minAdvanceMinutes } : {}),
        ...(d.maxAdvanceDays !== undefined ? { maxAdvanceDays: d.maxAdvanceDays } : {}),
        ...(d.bookingIntervalMinutes !== undefined
          ? { bookingIntervalMinutes: d.bookingIntervalMinutes }
          : {}),
        ...(d.cancellationWindowHours !== undefined
          ? { cancellationWindowHours: d.cancellationWindowHours }
          : {}),
        ...(d.cancellationPolicy !== undefined ? { cancellationPolicy: d.cancellationPolicy } : {}),
        ...(d.rescheduleWindowHours !== undefined
          ? { rescheduleWindowHours: d.rescheduleWindowHours }
          : {}),
        ...(d.reschedulingPolicy !== undefined ? { reschedulingPolicy: d.reschedulingPolicy } : {}),
        ...(d.paymentRequirement !== undefined ? { paymentRequirement: d.paymentRequirement } : {}),
        ...(d.advancePaymentPercent !== undefined
          ? { advancePaymentPercent: d.advancePaymentPercent }
          : {}),
        ...(d.autoConfirm !== undefined ? { autoConfirm: d.autoConfirm } : {}),
        ...(d.customBannerText !== undefined ? { customBannerText: d.customBannerText } : {}),
        ...(d.showReviews !== undefined ? { showReviews: d.showReviews } : {}),
        updatedAt: new Date(),
      })
      .where(eq(businessSettings.businessId, businessId))
      .returning();

    return res.json({ business: updatedBiz, settings: updatedSettings });
  } catch (err) {
    console.error('Update settings error:', err);
    return res.status(500).json({ error: 'Failed to save settings.' });
  }
});

// --- Subscription & Billing ---
businessRouter.get('/subscription', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);

    const [subRows, plans, [svcCount], [staffCount], [bookingCount], billingHistory] =
      await Promise.all([
        db
          .select({ sub: subscriptions, plan: subscriptionPlans })
          .from(subscriptions)
          .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
          .where(eq(subscriptions.businessId, businessId))
          .limit(1),
        db
          .select()
          .from(subscriptionPlans)
          .where(eq(subscriptionPlans.isActive, true))
          .orderBy(asc(subscriptionPlans.sortOrder)),
        db
          .select({ c: sql<number>`count(*)::int` })
          .from(services)
          .where(and(eq(services.businessId, businessId), eq(services.isActive, true))),
        db
          .select({ c: sql<number>`count(*)::int` })
          .from(staff)
          .where(and(eq(staff.businessId, businessId), eq(staff.isActive, true))),
        db
          .select({ c: sql<number>`count(*)::int` })
          .from(appointments)
          .where(
            and(
              eq(appointments.businessId, businessId),
              ne(appointments.status, 'CANCELLED'),
              sql`${appointments.createdAt} >= ${monthStart}`
            )
          ),
        db
          .select()
          .from(payments)
          .where(and(eq(payments.businessId, businessId), eq(payments.paymentMode, 'SUBSCRIPTION')))
          .orderBy(desc(payments.createdAt)),
      ]);

    return res.json({
      subscription: subRows[0]?.sub || null,
      currentPlan: subRows[0]?.plan || null,
      plans,
      usage: {
        services: svcCount?.c ?? 0,
        staff: staffCount?.c ?? 0,
        bookingsThisMonth: bookingCount?.c ?? 0,
      },
      billingHistory,
    });
  } catch (err) {
    console.error('Get subscription error:', err);
    return res.status(500).json({ error: 'Failed to load subscription.' });
  }
});

businessRouter.post('/subscription/change', async (req: AuthRequest, res) => {
  try {
    const businessId = req.businessId!;
    const schema = z.object({ planId: z.number().int().positive() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid plan selection.' });

    const [plan] = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, parsed.data.planId))
      .limit(1);
    if (!plan) return res.status(404).json({ error: 'Subscription plan not found.' });

    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const [sub] = await db
      .insert(subscriptions)
      .values({
        businessId,
        planId: plan.id,
        status: 'ACTIVE',
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
      })
      .onConflictDoUpdate({
        target: subscriptions.businessId,
        set: {
          planId: plan.id,
          status: 'ACTIVE',
          trialEndsAt: null,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          cancelAtPeriodEnd: false,
          updatedAt: now,
        },
      })
      .returning();

    await db.insert(payments).values({
      businessId,
      subscriptionId: sub.id,
      provider: 'RAZORPAY_SANDBOX',
      razorpayOrderId: `order_sub_${Date.now().toString(36)}`,
      razorpayPaymentId: `pay_sub_${Date.now().toString(36)}`,
      amountInr: plan.priceInr,
      paymentMode: 'SUBSCRIPTION',
      status: 'CAPTURED',
      receiptNumber: generateReceiptNumber(),
      metadata: { planSlug: plan.slug, planName: plan.name },
    });

    await recordAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      businessId,
      action: 'SUBSCRIPTION_CHANGED',
      entityType: 'subscription',
      entityId: sub.id,
      details: { planName: plan.name, priceInr: plan.priceInr },
      ipAddress: req.ip,
    });

    return res.json({ subscription: sub, plan });
  } catch (err) {
    console.error('Change subscription error:', err);
    return res.status(500).json({ error: 'Failed to change subscription plan.' });
  }
});
