import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  appointments,
  availabilityExceptions,
  businessSettings,
  businesses,
  customers,
  payments,
  reviews,
  services,
  staff,
  staffServices,
  subscriptionPlans,
  workingHours,
} from '../db/schema.ts';
import {
  createRateLimiter,
  optionalAuth,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  computeAvailableSlots,
  formatMinutesToTime,
  localDateTimeToUtc,
  parseTimeToMinutes,
} from '../lib/scheduling.ts';
import {
  generateBookingReference,
  generateReceiptNumber,
  verifyRazorpayWebhookSignature,
} from '../lib/security.ts';
import {
  createRazorpayOrder,
  enforceBusinessPlanQuota,
  generateSandboxRazorpaySignature,
  getRazorpayPublicInfo,
  isRazorpayLiveConfigured,
  sendTransactionalNotification,
  verifyServerRazorpaySignature,
} from './services.ts';

export const publicRouter = Router();

const bookingRateLimit = createRateLimiter(25, 60 * 1000);

async function loadBusinessSchedulingData(businessId: number, serviceId: number, date: string) {
  const [bizRow] = await db
    .select()
    .from(businesses)
    .where(and(eq(businesses.id, businessId), eq(businesses.status, 'ACTIVE')))
    .limit(1);

  if (!bizRow) return null;

  const [settingsRow] = await db
    .select()
    .from(businessSettings)
    .where(eq(businessSettings.businessId, businessId))
    .limit(1);

  const [serviceRow] = await db
    .select()
    .from(services)
    .where(and(eq(services.id, serviceId), eq(services.businessId, businessId), eq(services.isActive, true)))
    .limit(1);

  if (!serviceRow) return null;

  const assignedLinks = await db
    .select({ staffId: staffServices.staffId })
    .from(staffServices)
    .where(and(eq(staffServices.businessId, businessId), eq(staffServices.serviceId, serviceId)));

  const assignedIds = assignedLinks.map((a) => a.staffId);
  const allStaffRows =
    assignedIds.length > 0
      ? await db
          .select()
          .from(staff)
          .where(
            and(
              eq(staff.businessId, businessId),
              eq(staff.isActive, true),
              inArray(staff.id, assignedIds)
            )
          )
      : await db
          .select()
          .from(staff)
          .where(and(eq(staff.businessId, businessId), eq(staff.isActive, true)));

  const hoursRows = await db
    .select()
    .from(workingHours)
    .where(eq(workingHours.businessId, businessId));

  const exceptionRows = await db
    .select()
    .from(availabilityExceptions)
    .where(
      and(
        eq(availabilityExceptions.businessId, businessId),
        eq(availabilityExceptions.date, date)
      )
    );

  const existingBookings = await db
    .select()
    .from(appointments)
    .where(and(eq(appointments.businessId, businessId), eq(appointments.date, date)));

  const businessHours = hoursRows
    .filter((h) => h.staffId === null)
    .map((h) => ({
      dayOfWeek: h.dayOfWeek,
      isOpen: h.isOpen,
      startTime: h.startTime,
      endTime: h.endTime,
      breaks: h.breaks || [],
    }));

  const staffCandidates = allStaffRows.map((member) => ({
    id: member.id,
    name: member.name,
    roleTitle: member.roleTitle,
    workingHours: hoursRows
      .filter((h) => h.staffId === member.id)
      .map((h) => ({
        dayOfWeek: h.dayOfWeek,
        isOpen: h.isOpen,
        startTime: h.startTime,
        endTime: h.endTime,
        breaks: h.breaks || [],
      })),
  }));

  return {
    biz: bizRow,
    settings: settingsRow || {
      minAdvanceMinutes: 60,
      maxAdvanceDays: 60,
      bookingIntervalMinutes: 30,
      paymentRequirement: 'OPTIONAL',
      advancePaymentPercent: 25,
      holdDurationMinutes: 15,
      autoConfirm: true,
      cancellationPolicy: 'Free cancellation up to 12 hours before your appointment.',
      reschedulingPolicy: 'Reschedule up to 6 hours in advance.',
      razorpayEnabled: true,
    },
    service: serviceRow,
    businessHours,
    exceptions: exceptionRows.map((e) => ({
      date: e.date,
      staffId: e.staffId,
      isClosed: e.isClosed,
      startTime: e.startTime,
      endTime: e.endTime,
      reason: e.reason,
    })),
    staffCandidates,
    existingBookings,
  };
}

publicRouter.get('/plans', async (_req, res) => {
  try {
    const plans = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true))
      .orderBy(asc(subscriptionPlans.sortOrder));
    return res.json({ plans });
  } catch (err) {
    console.error('Fetch plans error:', err);
    return res.status(500).json({ error: 'Unable to load subscription plans.' });
  }
});

publicRouter.get('/businesses', async (_req, res) => {
  try {
    const list = await db
      .select({
        id: businesses.id,
        slug: businesses.slug,
        name: businesses.name,
        businessType: businesses.businessType,
        description: businesses.description,
        city: businesses.city,
        address: businesses.address,
        coverUrl: businesses.coverUrl,
        accentColor: businesses.accentColor,
      })
      .from(businesses)
      .where(eq(businesses.status, 'ACTIVE'))
      .orderBy(asc(businesses.id));

    return res.json({ businesses: list });
  } catch (err) {
    console.error('Fetch businesses error:', err);
    return res.status(500).json({ error: 'Unable to load businesses.' });
  }
});

publicRouter.get('/businesses/:slug', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').toLowerCase();
    const [biz] = await db
      .select()
      .from(businesses)
      .where(eq(businesses.slug, slug))
      .limit(1);

    if (!biz) {
      return res.status(404).json({ error: 'Business booking page not found.' });
    }
    if (biz.status !== 'ACTIVE') {
      return res
        .status(403)
        .json({ error: 'This business is currently not accepting online bookings.' });
    }

    const [settings] = await db
      .select()
      .from(businessSettings)
      .where(eq(businessSettings.businessId, biz.id))
      .limit(1);

    const bizServices = await db
      .select()
      .from(services)
      .where(and(eq(services.businessId, biz.id), eq(services.isActive, true)))
      .orderBy(asc(services.category), asc(services.id));

    const bizStaff = await db
      .select({
        id: staff.id,
        name: staff.name,
        roleTitle: staff.roleTitle,
        bio: staff.bio,
        avatarUrl: staff.avatarUrl,
      })
      .from(staff)
      .where(and(eq(staff.businessId, biz.id), eq(staff.isActive, true)))
      .orderBy(asc(staff.id));

    const staffServiceLinks = await db
      .select({ staffId: staffServices.staffId, serviceId: staffServices.serviceId })
      .from(staffServices)
      .where(eq(staffServices.businessId, biz.id));

    const bizHours = await db
      .select()
      .from(workingHours)
      .where(and(eq(workingHours.businessId, biz.id), sql`${workingHours.staffId} IS NULL`))
      .orderBy(asc(workingHours.dayOfWeek));

    const bizReviews = await db
      .select()
      .from(reviews)
      .where(and(eq(reviews.businessId, biz.id), eq(reviews.isVisible, true)))
      .orderBy(desc(reviews.createdAt))
      .limit(12);

    return res.json({
      business: biz,
      settings: settings || null,
      services: bizServices.map((svc) => ({
        ...svc,
        staffIds: staffServiceLinks
          .filter((l) => l.serviceId === svc.id)
          .map((l) => l.staffId),
      })),
      staff: bizStaff.map((member) => ({
        ...member,
        serviceIds: staffServiceLinks
          .filter((l) => l.staffId === member.id)
          .map((l) => l.serviceId),
      })),
      workingHours: bizHours,
      reviews: bizReviews,
      paymentGateway: getRazorpayPublicInfo(),
    });
  } catch (err) {
    console.error('Public business detail error:', err);
    return res.status(500).json({ error: 'Unable to load booking page.' });
  }
});

publicRouter.get('/businesses/:slug/slots', async (req, res) => {
  try {
    const slug = String(req.params.slug || '').toLowerCase();
    const serviceId = Number(req.query.serviceId);
    const date = String(req.query.date || '');
    const preferredStaffId = req.query.staffId ? Number(req.query.staffId) : null;

    if (!Number.isFinite(serviceId) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Valid serviceId and date (YYYY-MM-DD) are required.' });
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(and(eq(businesses.slug, slug), eq(businesses.status, 'ACTIVE')))
      .limit(1);

    if (!biz) {
      return res.status(404).json({ error: 'Business not found.' });
    }

    const data = await loadBusinessSchedulingData(biz.id, serviceId, date);
    if (!data) {
      return res.status(404).json({ error: 'Service not found or inactive.' });
    }

    const slots = computeAvailableSlots({
      date,
      timezone: data.biz.timezone,
      nowUtc: new Date(),
      durationMinutes: data.service.durationMinutes,
      bufferMinutes: data.service.bufferMinutes,
      bookingIntervalMinutes: data.settings.bookingIntervalMinutes,
      minAdvanceMinutes: data.settings.minAdvanceMinutes,
      maxAdvanceDays: data.settings.maxAdvanceDays,
      businessHours: data.businessHours,
      exceptions: data.exceptions,
      staffList: data.staffCandidates,
      existingBookings: data.existingBookings,
      preferredStaffId: preferredStaffId && Number.isFinite(preferredStaffId) ? preferredStaffId : null,
    });

    return res.json({
      date,
      timezone: data.biz.timezone,
      durationMinutes: data.service.durationMinutes,
      slots,
    });
  } catch (err) {
    console.error('Slot calculation error:', err);
    return res.status(500).json({ error: 'Failed to calculate available slots.' });
  }
});

const createBookingSchema = z.object({
  serviceId: z.number().int().positive(),
  staffId: z.number().int().positive().nullable().optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  customerName: z.string().trim().min(2, 'Please enter your full name').max(120),
  customerEmail: z.string().trim().email('Please enter a valid email address').max(180),
  customerPhone: z.string().trim().min(7, 'Please enter a valid phone number').max(30),
  customerNotes: z.string().trim().max(500).optional().default(''),
  paymentOption: z.enum(['FULL', 'ADVANCE', 'PAY_LATER']).default('PAY_LATER'),
});

publicRouter.post(
  '/businesses/:slug/bookings',
  bookingRateLimit,
  optionalAuth,
  async (req: AuthRequest, res) => {
    try {
      const slug = String(req.params.slug || '').toLowerCase();
      const parsed = createBookingSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid booking details' });
      }
      const input = parsed.data;

      const [biz] = await db
        .select()
        .from(businesses)
        .where(and(eq(businesses.slug, slug), eq(businesses.status, 'ACTIVE')))
        .limit(1);

      if (!biz) {
        return res.status(404).json({ error: 'Business not found or inactive.' });
      }

      // Check subscription monthly booking quota
      const quota = await enforceBusinessPlanQuota(biz.id, 'booking');
      if (!quota.allowed) {
        return res.status(403).json({ error: quota.reason });
      }

      // Concurrency-safe booking inside a PostgreSQL transaction with advisory lock on (businessId, date)
      const result = await db.transaction(async (tx) => {
        // Advisory transaction lock prevents simultaneous race conditions for same business & date
        const lockKey = `${biz.id}:${input.date}`;
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

        const [settings] = await tx
          .select()
          .from(businessSettings)
          .where(eq(businessSettings.businessId, biz.id))
          .limit(1);

        const [serviceRow] = await tx
          .select()
          .from(services)
          .where(
            and(
              eq(services.id, input.serviceId),
              eq(services.businessId, biz.id),
              eq(services.isActive, true)
            )
          )
          .limit(1);

        if (!serviceRow) {
          throw Object.assign(new Error('Selected service is no longer available.'), { status: 404 });
        }

        // Enforce business payment policy
        const reqMode = settings?.paymentRequirement || 'OPTIONAL';
        let chosenPaymentOption = input.paymentOption;
        if (serviceRow.priceInr <= 0) {
          chosenPaymentOption = 'PAY_LATER';
        } else if (reqMode === 'FULL' && chosenPaymentOption !== 'FULL') {
          chosenPaymentOption = 'FULL';
        } else if (reqMode === 'ADVANCE' && chosenPaymentOption === 'PAY_LATER') {
          chosenPaymentOption = 'ADVANCE';
        } else if (reqMode === 'PAY_LATER') {
          chosenPaymentOption = 'PAY_LATER';
        }

        // Load staff, hours, exceptions, and existing appointments inside transaction
        const assignedLinks = await tx
          .select({ staffId: staffServices.staffId })
          .from(staffServices)
          .where(and(eq(staffServices.businessId, biz.id), eq(staffServices.serviceId, serviceRow.id)));

        const assignedIds = assignedLinks.map((a) => a.staffId);
        const activeStaff =
          assignedIds.length > 0
            ? await tx
                .select()
                .from(staff)
                .where(
                  and(
                    eq(staff.businessId, biz.id),
                    eq(staff.isActive, true),
                    inArray(staff.id, assignedIds)
                  )
                )
            : await tx
                .select()
                .from(staff)
                .where(and(eq(staff.businessId, biz.id), eq(staff.isActive, true)));

        const hoursRows = await tx
          .select()
          .from(workingHours)
          .where(eq(workingHours.businessId, biz.id));

        const exceptionRows = await tx
          .select()
          .from(availabilityExceptions)
          .where(
            and(
              eq(availabilityExceptions.businessId, biz.id),
              eq(availabilityExceptions.date, input.date)
            )
          );

        const existingBookings = await tx
          .select()
          .from(appointments)
          .where(and(eq(appointments.businessId, biz.id), eq(appointments.date, input.date)));

        const nowUtc = new Date();
        const computedSlots = computeAvailableSlots({
          date: input.date,
          timezone: biz.timezone,
          nowUtc,
          durationMinutes: serviceRow.durationMinutes,
          bufferMinutes: serviceRow.bufferMinutes,
          bookingIntervalMinutes: settings?.bookingIntervalMinutes || 30,
          minAdvanceMinutes: settings?.minAdvanceMinutes ?? 60,
          maxAdvanceDays: settings?.maxAdvanceDays ?? 60,
          businessHours: hoursRows
            .filter((h) => h.staffId === null)
            .map((h) => ({
              dayOfWeek: h.dayOfWeek,
              isOpen: h.isOpen,
              startTime: h.startTime,
              endTime: h.endTime,
              breaks: h.breaks || [],
            })),
          exceptions: exceptionRows.map((e) => ({
            date: e.date,
            staffId: e.staffId,
            isClosed: e.isClosed,
            startTime: e.startTime,
            endTime: e.endTime,
            reason: e.reason,
          })),
          staffList: activeStaff.map((m) => ({
            id: m.id,
            name: m.name,
            roleTitle: m.roleTitle,
            workingHours: hoursRows
              .filter((h) => h.staffId === m.id)
              .map((h) => ({
                dayOfWeek: h.dayOfWeek,
                isOpen: h.isOpen,
                startTime: h.startTime,
                endTime: h.endTime,
                breaks: h.breaks || [],
              })),
          })),
          existingBookings,
          preferredStaffId: input.staffId || null,
        });

        const matchingSlot = computedSlots.find((s) => s.startTime === input.startTime);
        if (!matchingSlot) {
          throw Object.assign(
            new Error('This time slot is no longer available. Please pick another time.'),
            { status: 409 }
          );
        }

        const assignedStaffId =
          input.staffId && matchingSlot.availableStaffIds.includes(input.staffId)
            ? input.staffId
            : matchingSlot.assignedStaffId;

        const assignedStaffRow = activeStaff.find((m) => m.id === assignedStaffId)!;

        // Upsert tenant-scoped Customer CRM record
        const normalizedEmail = input.customerEmail.toLowerCase();
        const [customerRow] = await tx
          .insert(customers)
          .values({
            businessId: biz.id,
            userId: req.user?.id ?? null,
            name: input.customerName,
            email: normalizedEmail,
            phone: input.customerPhone,
            bookingsCount: 1,
            lastAppointmentAt: nowUtc,
          })
          .onConflictDoUpdate({
            target: [customers.businessId, customers.email],
            set: {
              name: input.customerName,
              phone: input.customerPhone,
              userId: req.user?.id ?? sql`${customers.userId}`,
              bookingsCount: sql`${customers.bookingsCount} + 1`,
              lastAppointmentAt: nowUtc,
              updatedAt: nowUtc,
            },
          })
          .returning();

        const referenceCode = generateBookingReference('BK');
        const endTime = formatMinutesToTime(
          parseTimeToMinutes(input.startTime) + serviceRow.durationMinutes
        );
        const startAtUtc = localDateTimeToUtc(input.date, input.startTime, biz.timezone);
        const endAtUtc = new Date(startAtUtc.getTime() + serviceRow.durationMinutes * 60000);

        const requiresOnlinePayment =
          chosenPaymentOption === 'FULL' || chosenPaymentOption === 'ADVANCE';

        const payableAmountInr =
          chosenPaymentOption === 'FULL'
            ? serviceRow.priceInr
            : chosenPaymentOption === 'ADVANCE'
              ? Math.max(
                  1,
                  Math.round(
                    (serviceRow.priceInr * (settings?.advancePaymentPercent || 25)) / 100
                  )
                )
              : 0;

        const holdMinutes = settings?.holdDurationMinutes || 15;
        const holdExpiresAt = requiresOnlinePayment
          ? new Date(nowUtc.getTime() + holdMinutes * 60000)
          : null;

        const initialStatus = requiresOnlinePayment
          ? 'PENDING'
          : settings?.autoConfirm !== false
            ? 'CONFIRMED'
            : 'PENDING';

        const [apptRow] = await tx
          .insert(appointments)
          .values({
            businessId: biz.id,
            referenceCode,
            serviceId: serviceRow.id,
            staffId: assignedStaffId,
            customerId: customerRow.id,
            userId: req.user?.id ?? null,
            customerName: input.customerName,
            customerEmail: normalizedEmail,
            customerPhone: input.customerPhone,
            date: input.date,
            startTime: input.startTime,
            endTime,
            startAtUtc,
            endAtUtc,
            timezone: biz.timezone,
            durationMinutes: serviceRow.durationMinutes,
            bufferMinutes: serviceRow.bufferMinutes,
            priceInr: serviceRow.priceInr,
            amountPaidInr: 0,
            status: initialStatus,
            paymentStatus: 'UNPAID',
            holdExpiresAt,
            customerNotes: input.customerNotes,
          })
          .returning();

        let paymentOrder: {
          paymentRecordId: number;
          orderId: string;
          amountInr: number;
          amountPaise: number;
          currency: string;
          provider: string;
          keyId: string;
          receiptNumber: string;
          paymentMode: string;
        } | null = null;

        if (requiresOnlinePayment && payableAmountInr > 0) {
          const receiptNumber = generateReceiptNumber();
          const rzpOrder = await createRazorpayOrder({
            amountInr: payableAmountInr,
            receipt: receiptNumber,
            notes: {
              referenceCode,
              businessSlug: biz.slug,
            },
          });

          const [paymentRow] = await tx
            .insert(payments)
            .values({
              businessId: biz.id,
              appointmentId: apptRow.id,
              customerId: customerRow.id,
              provider: rzpOrder.provider,
              razorpayOrderId: rzpOrder.orderId,
              amountInr: payableAmountInr,
              currency: 'INR',
              paymentMode: chosenPaymentOption,
              status: 'CREATED',
              receiptNumber,
              metadata: { referenceCode, serviceName: serviceRow.name },
            })
            .returning();

          paymentOrder = {
            paymentRecordId: paymentRow.id,
            orderId: rzpOrder.orderId,
            amountInr: payableAmountInr,
            amountPaise: rzpOrder.amountPaise,
            currency: rzpOrder.currency,
            provider: rzpOrder.provider,
            keyId: rzpOrder.keyId,
            receiptNumber,
            paymentMode: chosenPaymentOption,
          };
        }

        return {
          appointment: apptRow,
          service: serviceRow,
          staff: assignedStaffRow,
          paymentOrder,
          requiresOnlinePayment,
        };
      });

      // Send booking confirmation email immediately when no online payment is pending
      if (!result.requiresOnlinePayment) {
        await sendTransactionalNotification({
          type: 'BOOKING_CONFIRMATION',
          businessId: biz.id,
          appointmentId: result.appointment.id,
          businessName: biz.name,
          businessEmail: biz.email,
          businessPhone: biz.phone,
          businessAddress: `${biz.address}${biz.city ? `, ${biz.city}` : ''}`,
          accentColor: biz.accentColor,
          recipientEmail: result.appointment.customerEmail,
          recipientName: result.appointment.customerName,
          customerName: result.appointment.customerName,
          serviceName: result.service.name,
          staffName: result.staff.name,
          date: result.appointment.date,
          startTime: result.appointment.startTime,
          endTime: result.appointment.endTime,
          timezone: result.appointment.timezone,
          referenceCode: result.appointment.referenceCode,
          amountInr: result.appointment.priceInr,
        });
      }

      return res.status(201).json({
        appointment: result.appointment,
        service: result.service,
        staff: {
          id: result.staff.id,
          name: result.staff.name,
          roleTitle: result.staff.roleTitle,
        },
        paymentOrder: result.paymentOrder,
      });
    } catch (err: any) {
      const status = err?.status || 500;
      if (status < 500) {
        return res.status(status).json({ error: err.message });
      }
      console.error('Create booking error:', err);
      return res.status(500).json({ error: 'Could not complete booking. Please try again.' });
    }
  }
);

/**
 * Generates a valid Razorpay sandbox paymentId + HMAC signature ONLY when running in SANDBOX mode
 * so checkout still executes full server-side cryptographic signature verification.
 */
publicRouter.post('/payments/sandbox-simulate', bookingRateLimit, async (req, res) => {
  try {
    if (isRazorpayLiveConfigured()) {
      return res.status(403).json({ error: 'Sandbox simulation is disabled in live Razorpay mode.' });
    }
    const schema = z.object({
      orderId: z.string().min(4),
      outcome: z.enum(['SUCCESS', 'FAIL']).default('SUCCESS'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid orderId' });
    }

    const [paymentRow] = await db
      .select()
      .from(payments)
      .where(eq(payments.razorpayOrderId, parsed.data.orderId))
      .limit(1);

    if (!paymentRow || paymentRow.provider !== 'RAZORPAY_SANDBOX') {
      return res.status(404).json({ error: 'Sandbox payment order not found.' });
    }

    const paymentId = `pay_sbx_${crypto.randomBytes(6).toString('hex')}`;
    const signature = generateSandboxRazorpaySignature(parsed.data.orderId, paymentId);

    return res.json({
      orderId: parsed.data.orderId,
      paymentId,
      signature: parsed.data.outcome === 'SUCCESS' ? signature : 'invalid_sandbox_sig',
    });
  } catch (err) {
    console.error('Sandbox payment simulate error:', err);
    return res.status(500).json({ error: 'Sandbox simulation failed.' });
  }
});

publicRouter.post('/payments/verify', bookingRateLimit, async (req, res) => {
  try {
    const schema = z.object({
      razorpayOrderId: z.string().min(4),
      razorpayPaymentId: z.string().min(4),
      razorpaySignature: z.string().min(4),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Missing payment verification parameters.' });
    }

    const { razorpayOrderId, razorpayPaymentId, razorpaySignature } = parsed.data;

    const [paymentRow] = await db
      .select()
      .from(payments)
      .where(eq(payments.razorpayOrderId, razorpayOrderId))
      .limit(1);

    if (!paymentRow) {
      return res.status(404).json({ error: 'Payment order not found.' });
    }

    // Prevent duplicate payment processing
    if (paymentRow.status === 'CAPTURED') {
      const [appt] = paymentRow.appointmentId
        ? await db
            .select()
            .from(appointments)
            .where(eq(appointments.id, paymentRow.appointmentId))
            .limit(1)
        : [null];
      return res.json({
        verified: true,
        duplicate: true,
        payment: paymentRow,
        appointment: appt,
      });
    }

    const isValidSig = verifyServerRazorpaySignature(
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      paymentRow.provider
    );

    if (!isValidSig) {
      await db
        .update(payments)
        .set({ status: 'FAILED', updatedAt: new Date() })
        .where(eq(payments.id, paymentRow.id));

      if (paymentRow.appointmentId) {
        await db
          .update(appointments)
          .set({ paymentStatus: 'FAILED', updatedAt: new Date() })
          .where(eq(appointments.id, paymentRow.appointmentId));
      }
      return res.status(400).json({ error: 'Payment signature verification failed.' });
    }

    const updatedPayment = await db.transaction(async (tx) => {
      const [pay] = await tx
        .update(payments)
        .set({
          razorpayPaymentId,
          razorpaySignature,
          status: 'CAPTURED',
          updatedAt: new Date(),
        })
        .where(eq(payments.id, paymentRow.id))
        .returning();

      let updatedAppt = null;
      if (pay.appointmentId) {
        const [existingAppt] = await tx
          .select()
          .from(appointments)
          .where(eq(appointments.id, pay.appointmentId))
          .limit(1);

        if (existingAppt) {
          const newPaid = (existingAppt.amountPaidInr || 0) + pay.amountInr;
          const newPayStatus = newPaid >= existingAppt.priceInr ? 'PAID' : 'PARTIAL';
          const [appt] = await tx
            .update(appointments)
            .set({
              amountPaidInr: newPaid,
              paymentStatus: newPayStatus,
              status: 'CONFIRMED',
              holdExpiresAt: null,
              updatedAt: new Date(),
            })
            .where(eq(appointments.id, existingAppt.id))
            .returning();
          updatedAppt = appt;

          await tx
            .update(customers)
            .set({
              totalSpentInr: sql`${customers.totalSpentInr} + ${pay.amountInr}`,
              updatedAt: new Date(),
            })
            .where(eq(customers.id, existingAppt.customerId));
        }
      }
      return { pay, updatedAppt };
    });

    // Send booking & payment confirmation emails
    if (updatedPayment.updatedAppt) {
      const appt = updatedPayment.updatedAppt;
      const [[biz], [svc], [member]] = await Promise.all([
        db.select().from(businesses).where(eq(businesses.id, appt.businessId)).limit(1),
        db.select().from(services).where(eq(services.id, appt.serviceId)).limit(1),
        db.select().from(staff).where(eq(staff.id, appt.staffId)).limit(1),
      ]);
      if (biz && svc && member) {
        const baseMail = {
          businessId: biz.id,
          appointmentId: appt.id,
          businessName: biz.name,
          businessEmail: biz.email,
          businessPhone: biz.phone,
          businessAddress: `${biz.address}${biz.city ? `, ${biz.city}` : ''}`,
          accentColor: biz.accentColor,
          recipientEmail: appt.customerEmail,
          recipientName: appt.customerName,
          customerName: appt.customerName,
          serviceName: svc.name,
          staffName: member.name,
          date: appt.date,
          startTime: appt.startTime,
          endTime: appt.endTime,
          timezone: appt.timezone,
          referenceCode: appt.referenceCode,
          amountInr: updatedPayment.pay.amountInr,
          receiptNumber: updatedPayment.pay.receiptNumber,
        };
        await sendTransactionalNotification({ ...baseMail, type: 'BOOKING_CONFIRMATION' });
        await sendTransactionalNotification({ ...baseMail, type: 'PAYMENT_CONFIRMATION' });
      }
    }

    return res.json({
      verified: true,
      payment: updatedPayment.pay,
      appointment: updatedPayment.updatedAppt,
    });
  } catch (err) {
    console.error('Payment verification error:', err);
    return res.status(500).json({ error: 'Unable to verify payment.' });
  }
});

publicRouter.post('/payments/fail', async (req, res) => {
  try {
    const schema = z.object({ razorpayOrderId: z.string().min(4), reason: z.string().optional() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid orderId' });

    const [paymentRow] = await db
      .select()
      .from(payments)
      .where(eq(payments.razorpayOrderId, parsed.data.razorpayOrderId))
      .limit(1);

    if (!paymentRow) return res.status(404).json({ error: 'Order not found' });

    await db
      .update(payments)
      .set({ status: 'FAILED', updatedAt: new Date() })
      .where(eq(payments.id, paymentRow.id));

    if (paymentRow.appointmentId) {
      const [appt] = await db
        .update(appointments)
        .set({
          paymentStatus: 'FAILED',
          status: 'CANCELLED',
          cancelReason: parsed.data.reason || 'Payment failed',
          updatedAt: new Date(),
        })
        .where(eq(appointments.id, paymentRow.appointmentId))
        .returning();

      if (appt) {
        const [[biz], [svc], [member]] = await Promise.all([
          db.select().from(businesses).where(eq(businesses.id, appt.businessId)).limit(1),
          db.select().from(services).where(eq(services.id, appt.serviceId)).limit(1),
          db.select().from(staff).where(eq(staff.id, appt.staffId)).limit(1),
        ]);
        if (biz && svc && member) {
          await sendTransactionalNotification({
            type: 'PAYMENT_FAILURE',
            businessId: biz.id,
            appointmentId: appt.id,
            businessName: biz.name,
            businessEmail: biz.email,
            businessPhone: biz.phone,
            accentColor: biz.accentColor,
            recipientEmail: appt.customerEmail,
            recipientName: appt.customerName,
            customerName: appt.customerName,
            serviceName: svc.name,
            staffName: member.name,
            date: appt.date,
            startTime: appt.startTime,
            endTime: appt.endTime,
            timezone: appt.timezone,
            referenceCode: appt.referenceCode,
            amountInr: paymentRow.amountInr,
          });
        }
      }
    }

    return res.json({ status: 'FAILED', message: 'Payment marked failed and slot released.' });
  } catch (err) {
    console.error('Payment fail route error:', err);
    return res.status(500).json({ error: 'Failed to update payment status.' });
  }
});

publicRouter.post('/payments/razorpay/webhook', async (req: any, res) => {
  try {
    const signature = String(req.headers['x-razorpay-signature'] || '');
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET || '';
    if (!webhookSecret) {
      return res.status(503).json({ error: 'Webhook secret not configured.' });
    }
    const rawBody = req.rawBody || JSON.stringify(req.body);
    if (!verifyRazorpayWebhookSignature(rawBody, signature, webhookSecret)) {
      return res.status(401).json({ error: 'Invalid webhook signature.' });
    }

    const event = req.body?.event;
    const payEntity = req.body?.payload?.payment?.entity;
    if (event === 'payment.captured' && payEntity?.order_id) {
      await db
        .update(payments)
        .set({
          razorpayPaymentId: payEntity.id,
          status: 'CAPTURED',
          updatedAt: new Date(),
        })
        .where(eq(payments.razorpayOrderId, payEntity.order_id));
    }

    return res.json({ received: true });
  } catch (err) {
    console.error('Webhook error:', err);
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
});

publicRouter.get('/bookings/:referenceCode', async (req, res) => {
  try {
    const ref = String(req.params.referenceCode || '').toUpperCase();
    const [appt] = await db
      .select()
      .from(appointments)
      .where(eq(appointments.referenceCode, ref))
      .limit(1);

    if (!appt) {
      return res.status(404).json({ error: 'Booking confirmation not found.' });
    }

    const [[biz], [svc], [member], payRows] = await Promise.all([
      db.select().from(businesses).where(eq(businesses.id, appt.businessId)).limit(1),
      db.select().from(services).where(eq(services.id, appt.serviceId)).limit(1),
      db.select().from(staff).where(eq(staff.id, appt.staffId)).limit(1),
      db
        .select()
        .from(payments)
        .where(eq(payments.appointmentId, appt.id))
        .orderBy(desc(payments.createdAt)),
    ]);

    return res.json({
      appointment: appt,
      business: biz,
      service: svc,
      staff: member ? { id: member.id, name: member.name, roleTitle: member.roleTitle } : null,
      payments: payRows,
    });
  } catch (err) {
    console.error('Fetch booking confirmation error:', err);
    return res.status(500).json({ error: 'Unable to fetch booking details.' });
  }
});

publicRouter.post('/businesses/:slug/reviews', bookingRateLimit, async (req, res) => {
  try {
    const slug = String(req.params.slug || '').toLowerCase();
    const schema = z.object({
      customerName: z.string().trim().min(2).max(80),
      serviceName: z.string().trim().max(120).optional().default(''),
      rating: z.number().int().min(1).max(5),
      comment: z.string().trim().min(5).max(600),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide your name, rating, and review.' });
    }

    const [biz] = await db
      .select()
      .from(businesses)
      .where(and(eq(businesses.slug, slug), eq(businesses.status, 'ACTIVE')))
      .limit(1);
    if (!biz) return res.status(404).json({ error: 'Business not found.' });

    const [inserted] = await db
      .insert(reviews)
      .values({
        businessId: biz.id,
        customerName: parsed.data.customerName,
        serviceName: parsed.data.serviceName,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
      })
      .returning();

    return res.status(201).json({ review: inserted });
  } catch (err) {
    console.error('Create review error:', err);
    return res.status(500).json({ error: 'Failed to submit review.' });
  }
});
