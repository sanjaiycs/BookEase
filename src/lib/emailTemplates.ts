import { escapeHtml } from './security.ts';
import { formatTimeDisplay } from './scheduling.ts';

export type EmailNotificationType =
  | 'BOOKING_CONFIRMATION'
  | 'BOOKING_CANCELLATION'
  | 'APPOINTMENT_RESCHEDULED'
  | 'APPOINTMENT_REMINDER'
  | 'PAYMENT_CONFIRMATION'
  | 'PAYMENT_FAILURE';

export interface EmailTemplatePayload {
  type: EmailNotificationType;
  businessName: string;
  businessEmail: string;
  businessPhone?: string;
  businessAddress?: string;
  accentColor?: string;
  customerName: string;
  serviceName: string;
  staffName: string;
  date: string;
  startTime: string;
  endTime: string;
  timezone: string;
  referenceCode: string;
  amountInr?: number;
  receiptNumber?: string;
  reason?: string;
}

export function buildTransactionalEmail(payload: EmailTemplatePayload): {
  subject: string;
  html: string;
} {
  const accent = /^#[0-9a-fA-F]{6}$/.test(payload.accentColor || '')
    ? payload.accentColor!
    : '#4F46E5';

  const titles: Record<EmailNotificationType, { subject: string; heading: string; intro: string }> = {
    BOOKING_CONFIRMATION: {
      subject: `Booking confirmed · ${payload.serviceName} at ${payload.businessName} (${payload.referenceCode})`,
      heading: 'Your appointment is confirmed',
      intro: `Thank you for booking with ${payload.businessName}. Here are your reservation details.`,
    },
    BOOKING_CANCELLATION: {
      subject: `Appointment cancelled · ${payload.referenceCode} (${payload.businessName})`,
      heading: 'Your appointment has been cancelled',
      intro: payload.reason
        ? `Your booking has been cancelled. Note: ${payload.reason}`
        : `Your booking with ${payload.businessName} has been cancelled and the slot has been released.`,
    },
    APPOINTMENT_RESCHEDULED: {
      subject: `Appointment rescheduled · ${payload.serviceName} (${payload.referenceCode})`,
      heading: 'Your appointment time has been updated',
      intro: `Your reservation at ${payload.businessName} has been moved to a new date and time.`,
    },
    APPOINTMENT_REMINDER: {
      subject: `Reminder: ${payload.serviceName} tomorrow at ${formatTimeDisplay(payload.startTime)}`,
      heading: 'Upcoming appointment reminder',
      intro: `This is a friendly reminder about your upcoming visit to ${payload.businessName}.`,
    },
    PAYMENT_CONFIRMATION: {
      subject: `Payment receipt · ₹${payload.amountInr ?? 0} paid to ${payload.businessName}`,
      heading: 'Payment received',
      intro: `We have verified and recorded your payment for booking ${payload.referenceCode}.`,
    },
    PAYMENT_FAILURE: {
      subject: `Payment unsuccessful · ${payload.referenceCode} (${payload.businessName})`,
      heading: 'Payment could not be completed',
      intro: `Your payment attempt for ${payload.serviceName} did not succeed. Your temporary slot hold may expire unless completed.`,
    },
  };

  const meta = titles[payload.type];
  const safeBiz = escapeHtml(payload.businessName);
  const safeCustomer = escapeHtml(payload.customerName);
  const safeService = escapeHtml(payload.serviceName);
  const safeStaff = escapeHtml(payload.staffName);
  const safeRef = escapeHtml(payload.referenceCode);
  const safeDate = escapeHtml(payload.date);
  const safeTime = `${escapeHtml(formatTimeDisplay(payload.startTime))} – ${escapeHtml(formatTimeDisplay(payload.endTime))} (${escapeHtml(payload.timezone)})`;

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#F8FAFC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E2E8F0;border-radius:12px;overflow:hidden;">
    <div style="padding:20px 28px;border-bottom:1px solid #E2E8F0;">
      <div style="font-size:15px;font-weight:700;color:${accent};letter-spacing:-0.01em;">${safeBiz}</div>
      <h1 style="margin:12px 0 6px;font-size:20px;font-weight:700;color:#0F172A;">${escapeHtml(meta.heading)}</h1>
      <p style="margin:0;font-size:14px;line-height:1.55;color:#475569;">Hi ${safeCustomer}, ${escapeHtml(meta.intro)}</p>
    </div>
    <div style="padding:24px 28px;">
      <table style="width:100%;border-collapse:collapse;font-size:14px;">
        <tr><td style="padding:8px 0;color:#64748B;">Booking reference</td><td style="padding:8px 0;text-align:right;font-family:monospace;font-weight:600;">${safeRef}</td></tr>
        <tr><td style="padding:8px 0;border-top:1px solid #F1F5F9;color:#64748B;">Service</td><td style="padding:8px 0;border-top:1px solid #F1F5F9;text-align:right;font-weight:600;">${safeService}</td></tr>
        <tr><td style="padding:8px 0;border-top:1px solid #F1F5F9;color:#64748B;">Specialist</td><td style="padding:8px 0;border-top:1px solid #F1F5F9;text-align:right;">${safeStaff}</td></tr>
        <tr><td style="padding:8px 0;border-top:1px solid #F1F5F9;color:#64748B;">Date</td><td style="padding:8px 0;border-top:1px solid #F1F5F9;text-align:right;">${safeDate}</td></tr>
        <tr><td style="padding:8px 0;border-top:1px solid #F1F5F9;color:#64748B;">Time</td><td style="padding:8px 0;border-top:1px solid #F1F5F9;text-align:right;">${safeTime}</td></tr>
        ${
          typeof payload.amountInr === 'number'
            ? `<tr><td style="padding:8px 0;border-top:1px solid #F1F5F9;color:#64748B;">Amount</td><td style="padding:8px 0;border-top:1px solid #F1F5F9;text-align:right;font-weight:600;">₹${payload.amountInr.toLocaleString('en-IN')}</td></tr>`
            : ''
        }
        ${
          payload.receiptNumber
            ? `<tr><td style="padding:8px 0;border-top:1px solid #F1F5F9;color:#64748B;">Receipt</td><td style="padding:8px 0;border-top:1px solid #F1F5F9;text-align:right;font-family:monospace;">${escapeHtml(payload.receiptNumber)}</td></tr>`
            : ''
        }
      </table>
    </div>
    <div style="padding:16px 28px;background:#F8FAFC;border-top:1px solid #E2E8F0;font-size:12px;color:#64748B;">
      <div>${safeBiz}${payload.businessAddress ? ` · ${escapeHtml(payload.businessAddress)}` : ''}</div>
      <div style="margin-top:4px;">${escapeHtml(payload.businessEmail)}${payload.businessPhone ? ` · ${escapeHtml(payload.businessPhone)}` : ''}</div>
    </div>
  </div>
</body>
</html>`;

  return { subject: meta.subject, html };
}
