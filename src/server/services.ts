import crypto from 'node:crypto';
import { and, eq, gte, lt, ne, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  appointments,
  auditLogs,
  businesses,
  notifications,
  services,
  staff,
  subscriptionPlans,
  subscriptions,
} from '../db/schema.ts';
import {
  buildTransactionalEmail,
  type EmailTemplatePayload,
} from '../lib/emailTemplates.ts';
import {
  checkPlanQuota,
  computeRazorpaySignature,
  verifyRazorpayPaymentSignature,
} from '../lib/security.ts';

const SANDBOX_RAZORPAY_SECRET = 'bookease_sandbox_rzp_secret_v1';

export function isRazorpayLiveConfigured(): boolean {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

export function isResendLiveConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export function getRazorpayPublicInfo() {
  return {
    mode: isRazorpayLiveConfigured() ? 'LIVE' : 'SANDBOX',
    keyId: process.env.RAZORPAY_KEY_ID || 'rzp_test_bookease_sandbox',
  };
}

export async function createRazorpayOrder(params: {
  amountInr: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{
  orderId: string;
  amountPaise: number;
  currency: string;
  provider: 'RAZORPAY' | 'RAZORPAY_SANDBOX';
  keyId: string;
}> {
  const amountPaise = Math.max(100, Math.round(params.amountInr * 100));

  if (isRazorpayLiveConfigured()) {
    const authHeader = Buffer.from(
      `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
    ).toString('base64');

    const response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt: params.receipt,
        notes: params.notes || {},
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Razorpay order creation failed: ${errText}`);
    }

    const data = (await response.json()) as { id: string; amount: number; currency: string };
    return {
      orderId: data.id,
      amountPaise: data.amount,
      currency: data.currency,
      provider: 'RAZORPAY',
      keyId: process.env.RAZORPAY_KEY_ID!,
    };
  }

  // Clearly labeled Sandbox Order when Razorpay credentials aren't configured
  const orderId = `order_sbx_${crypto.randomBytes(6).toString('hex')}`;
  return {
    orderId,
    amountPaise,
    currency: 'INR',
    provider: 'RAZORPAY_SANDBOX',
    keyId: 'rzp_test_bookease_sandbox',
  };
}

export function generateSandboxRazorpaySignature(orderId: string, paymentId: string): string {
  const secret = process.env.RAZORPAY_KEY_SECRET || SANDBOX_RAZORPAY_SECRET;
  return computeRazorpaySignature(orderId, paymentId, secret);
}

export function verifyServerRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  provider: string
): boolean {
  const secret =
    provider === 'RAZORPAY' && process.env.RAZORPAY_KEY_SECRET
      ? process.env.RAZORPAY_KEY_SECRET
      : SANDBOX_RAZORPAY_SECRET;
  return verifyRazorpayPaymentSignature(orderId, paymentId, signature, secret);
}

/**
 * Dispatches transactional email via Resend when RESEND_API_KEY is configured,
 * or records in the PostgreSQL sandbox outbox with full branded HTML template.
 */
export async function sendTransactionalNotification(
  payload: EmailTemplatePayload & {
    businessId: number;
    appointmentId?: number | null;
    recipientEmail: string;
    recipientName: string;
  }
) {
  const { subject, html } = buildTransactionalEmail(payload);
  let provider: 'RESEND' | 'SANDBOX_OUTBOX' = 'SANDBOX_OUTBOX';
  let status: 'SENT' | 'FAILED' = 'SENT';
  let externalId: string | null = null;
  let errorMessage: string | null = null;

  if (isResendLiveConfigured()) {
    provider = 'RESEND';
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM_EMAIL || 'BookEase <bookings@bookease.app>',
          to: [payload.recipientEmail],
          subject,
          html,
        }),
      });
      if (!res.ok) {
        status = 'FAILED';
        errorMessage = await res.text();
      } else {
        const json = (await res.json()) as { id?: string };
        externalId = json.id || null;
      }
    } catch (err: any) {
      status = 'FAILED';
      errorMessage = err?.message || 'Resend delivery failed';
    }
  }

  const inserted = await db
    .insert(notifications)
    .values({
      businessId: payload.businessId,
      appointmentId: payload.appointmentId ?? null,
      recipientEmail: payload.recipientEmail,
      recipientName: payload.recipientName,
      type: payload.type,
      subject,
      htmlBody: html,
      provider,
      status,
      externalId,
      errorMessage,
      sentAt: new Date(),
    })
    .returning();

  return inserted[0];
}

export async function recordAuditLog(params: {
  actorUserId?: number | null;
  actorEmail: string;
  businessId?: number | null;
  action: string;
  entityType: string;
  entityId?: string | number;
  details?: Record<string, unknown>;
  ipAddress?: string;
}) {
  try {
    await db.insert(auditLogs).values({
      actorUserId: params.actorUserId ?? null,
      actorEmail: params.actorEmail,
      businessId: params.businessId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId !== undefined ? String(params.entityId) : '',
      details: params.details || {},
      ipAddress: params.ipAddress || '',
    });
  } catch (err) {
    console.error('Failed to record audit log:', err);
  }
}

export async function enforceBusinessPlanQuota(
  businessId: number,
  resource: 'booking' | 'service' | 'staff'
): Promise<{ allowed: boolean; reason?: string; planName?: string }> {
  const subRows = await db
    .select({
      status: subscriptions.status,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
      planName: subscriptionPlans.name,
      maxBookingsPerMonth: subscriptionPlans.maxBookingsPerMonth,
      maxServices: subscriptionPlans.maxServices,
      maxStaff: subscriptionPlans.maxStaff,
    })
    .from(subscriptions)
    .innerJoin(subscriptionPlans, eq(subscriptions.planId, subscriptionPlans.id))
    .where(eq(subscriptions.businessId, businessId))
    .limit(1);

  const sub = subRows[0];
  if (!sub) {
    return { allowed: true };
  }

  if (sub.status === 'EXPIRED' || sub.status === 'CANCELLED') {
    return {
      allowed: false,
      reason: 'Subscription is inactive. Renew your plan to continue.',
    };
  }

  let currentCount = 0;
  if (resource === 'service') {
    const r = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(services)
      .where(and(eq(services.businessId, businessId), eq(services.isActive, true)));
    currentCount = r[0]?.c ?? 0;
  } else if (resource === 'staff') {
    const r = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(staff)
      .where(and(eq(staff.businessId, businessId), eq(staff.isActive, true)));
    currentCount = r[0]?.c ?? 0;
  } else if (resource === 'booking') {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const r = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(appointments)
      .where(
        and(
          eq(appointments.businessId, businessId),
          ne(appointments.status, 'CANCELLED'),
          gte(appointments.createdAt, monthStart)
        )
      );
    currentCount = r[0]?.c ?? 0;
  }

  const check = checkPlanQuota(sub, resource, currentCount);
  return { ...check, planName: sub.planName };
}

/**
 * Background sweep: releases expired unpaid PENDING holds and sends 24h appointment reminders.
 */
export async function runScheduledBookingMaintenance(): Promise<{
  releasedHolds: number;
  remindersSent: number;
}> {
  const now = new Date();
  let releasedHolds = 0;
  let remindersSent = 0;

  try {
    // 1. Release expired unpaid holds
    const expired = await db
      .update(appointments)
      .set({
        status: 'CANCELLED',
        cancelReason: 'Payment reservation expired automatically',
        updatedAt: now,
      })
      .where(
        and(
          eq(appointments.status, 'PENDING'),
          eq(appointments.paymentStatus, 'UNPAID'),
          lt(appointments.holdExpiresAt, now)
        )
      )
      .returning({ id: appointments.id });
    releasedHolds = expired.length;

    // 2. Send reminders for confirmed bookings starting within the next 24 hours
    const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const dueForReminder = await db
      .select({
        appt: appointments,
        biz: businesses,
        svc: services,
        member: staff,
      })
      .from(appointments)
      .innerJoin(businesses, eq(appointments.businessId, businesses.id))
      .innerJoin(services, eq(appointments.serviceId, services.id))
      .innerJoin(staff, eq(appointments.staffId, staff.id))
      .where(
        and(
          eq(appointments.status, 'CONFIRMED'),
          gte(appointments.startAtUtc, now),
          lt(appointments.startAtUtc, in24Hours),
          sql`${appointments.reminderSentAt} IS NULL`
        )
      )
      .limit(20);

    for (const row of dueForReminder) {
      await sendTransactionalNotification({
        type: 'APPOINTMENT_REMINDER',
        businessId: row.biz.id,
        appointmentId: row.appt.id,
        businessName: row.biz.name,
        businessEmail: row.biz.email,
        businessPhone: row.biz.phone,
        businessAddress: `${row.biz.address}${row.biz.city ? `, ${row.biz.city}` : ''}`,
        accentColor: row.biz.accentColor,
        recipientEmail: row.appt.customerEmail,
        recipientName: row.appt.customerName,
        customerName: row.appt.customerName,
        serviceName: row.svc.name,
        staffName: row.member.name,
        date: row.appt.date,
        startTime: row.appt.startTime,
        endTime: row.appt.endTime,
        timezone: row.appt.timezone,
        referenceCode: row.appt.referenceCode,
      });
      await db
        .update(appointments)
        .set({ reminderSentAt: now, updatedAt: now })
        .where(eq(appointments.id, row.appt.id));
      remindersSent += 1;
    }
  } catch (err) {
    console.error('Scheduled booking maintenance error:', err);
  }

  return { releasedHolds, remindersSent };
}
