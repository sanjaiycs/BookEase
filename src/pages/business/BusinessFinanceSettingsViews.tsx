import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Check, Download, ExternalLink, Mail, RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusLabel,
  Textarea,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { formatInr } from '../../lib/cn';

const PIE_COLORS = ['#16A34A', '#4F46E5', '#D97706', '#DC2626', '#64748B'];

// --- 1. Payments & Refunds + Email Outbox ---
export function BusinessPaymentsView() {
  const { apiFetch } = useAuth();
  const [payments, setPayments] = useState<any[]>([]);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [resendLive, setResendLive] = useState(false);
  const [tab, setTab] = useState<'payments' | 'emails'>('payments');
  const [previewEmail, setPreviewEmail] = useState<any>(null);
  const [statusMsg, setStatusMsg] = useState('');

  const load = async () => {
    const [pRes, nRes] = await Promise.all([
      apiFetch('/api/business/payments'),
      apiFetch('/api/business/notifications'),
    ]);
    setPayments(pRes.payments || []);
    setNotifications(nRes.notifications || []);
    setResendLive(Boolean(nRes.resendConfigured));
  };

  useEffect(() => {
    load();
  }, []);

  const handleRefund = async (id: number) => {
    setStatusMsg('');
    try {
      await apiFetch(`/api/business/payments/${id}/refund`, { method: 'POST' });
      setStatusMsg('Refund recorded and appointment payment status updated.');
      await load();
    } catch (err: any) {
      setStatusMsg(err.message);
    }
  };

  const handleDownloadReceipt = (p: any) => {
    const txt = [
      `Receipt: ${p.receiptNumber}`,
      `Date: ${new Date(p.createdAt).toLocaleString('en-IN')}`,
      `Customer: ${p.customerName || 'Subscription Billing'}`,
      `Booking Ref: ${p.referenceCode || 'SaaS Plan'}`,
      `Amount: INR ${p.amountInr}`,
      `Mode: ${p.paymentMode}`,
      `Provider: ${p.provider}`,
      `Status: ${p.status}`,
      p.razorpayPaymentId ? `Razorpay Payment ID: ${p.razorpayPaymentId}` : '',
    ].join('\n');
    const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${p.receiptNumber}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleTriggerReminders = async () => {
    const res = await apiFetch('/api/business/notifications/run-reminders', { method: 'POST' });
    setStatusMsg(
      `Maintenance complete: ${res.releasedHolds} expired hold(s) released, ${res.remindersSent} reminder(s) dispatched.`
    );
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-[6px]">
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`btn-3d px-3.5 py-1.5 text-xs font-semibold rounded-[5px] ${
              tab === 'payments'
                ? 'btn-3d-primary'
                : 'btn-3d-ghost text-slate-700 dark:text-slate-300'
            }`}
          >
            Transactions & Refunds
          </button>
          <button
            type="button"
            onClick={() => setTab('emails')}
            className={`btn-3d px-3.5 py-1.5 text-xs font-semibold rounded-[5px] ${
              tab === 'emails'
                ? 'btn-3d-primary'
                : 'btn-3d-ghost text-slate-700 dark:text-slate-300'
            }`}
          >
            Transactional Emails ({notifications.length})
          </button>
        </div>

        {tab === 'emails' && (
          <Button size="sm" variant="outline" onClick={handleTriggerReminders}>
            <RefreshCw className="w-3.5 h-3.5" />
            Run reminder & hold sweep
          </Button>
        )}
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs text-indigo-800 dark:text-indigo-200">
          {statusMsg}
        </div>
      )}

      {tab === 'payments' ? (
        <Card className="overflow-hidden">
          {payments.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No transactions yet"
                description="Completed Razorpay payments and subscription charges appear here."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500">
                    <th className="py-3 px-4">Receipt</th>
                    <th className="py-3 px-4">Customer / Ref</th>
                    <th className="py-3 px-4">Mode & Provider</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {payments.map((p) => (
                    <tr key={p.id}>
                      <td className="py-3 px-4 font-mono text-xs">{p.receiptNumber}</td>
                      <td className="py-3 px-4">
                        <div className="font-medium">
                          {p.customerName || 'BookEase Subscription'}
                        </div>
                        <div className="text-xs text-slate-500 font-mono">
                          {p.referenceCode || p.razorpayPaymentId || p.razorpayOrderId}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400">
                        {p.paymentMode} · {p.provider === 'RAZORPAY' ? 'Razorpay Live' : 'Razorpay Sandbox'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                        {formatInr(p.amountInr)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={p.status} />
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleDownloadReceipt(p)}
                        >
                          <Download className="w-3.5 h-3.5" />
                          Receipt
                        </Button>
                        {p.status === 'CAPTURED' && p.paymentMode !== 'SUBSCRIPTION' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRefund(p.id)}
                          >
                            Refund
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 flex items-center justify-between">
            <span>
              Delivery mode:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {resendLive ? 'Resend Live API' : 'Sandbox Outbox (set RESEND_API_KEY for live email delivery)'}
              </strong>
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {notifications.map((n) => (
              <div
                key={n.id}
                className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{n.subject}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    To: {n.recipientEmail} · {n.type.replace(/_/g, ' ')} ·{' '}
                    <StatusLabel status={n.status} />
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => setPreviewEmail(n)}>
                  <Mail className="w-3.5 h-3.5" />
                  Preview HTML
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      <Modal
        open={Boolean(previewEmail)}
        onClose={() => setPreviewEmail(null)}
        title={previewEmail?.subject || 'Email Preview'}
        description={previewEmail ? `To: ${previewEmail.recipientEmail}` : ''}
        maxWidth="max-w-2xl"
      >
        {previewEmail && (
          <iframe
            title="Branded transactional email preview"
            sandbox=""
            srcDoc={previewEmail.htmlBody}
            className="w-full h-[460px] rounded-lg border border-slate-200 dark:border-slate-800 bg-white"
          />
        )}
      </Modal>
    </div>
  );
}

const STATUS_DISPLAY: Record<string, string> = {
  CONFIRMED: 'Confirmed',
  COMPLETED: 'Completed',
  PENDING: 'Pending',
  CANCELLED: 'Cancelled',
  NO_SHOW: 'No-show',
};

const TOOLTIP_STYLE = {
  backgroundColor: '#0F172A',
  border: '1px solid #1E293B',
  borderRadius: '8px',
  color: '#F8FAFC',
  fontSize: '12px',
};

// --- 2. Analytics View ---
export function BusinessAnalyticsView({ overview }: { overview: any }) {
  if (!overview) return null;
  const { charts } = overview;

  const formattedDistribution = (charts.statusDistribution || []).map((item: any) => ({
    ...item,
    label: STATUS_DISPLAY[item.status] || item.status,
  }));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <Card className="p-6">
        <h3 className="font-display text-sm font-semibold mb-4">Weekly booking trends</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={charts.weeklyTrends}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.35} />
              <XAxis dataKey="day" tick={{ fontSize: 12 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                itemStyle={{ color: '#F8FAFC' }}
                labelStyle={{ color: '#94A3B8', marginBottom: '2px' }}
              />
              <Bar dataKey="bookings" fill="#4F46E5" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="p-6">
        <h3 className="font-display text-sm font-semibold mb-4">Monthly revenue (INR)</h3>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={charts.monthlyRevenue}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.35} />
              <XAxis dataKey="month" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                itemStyle={{ color: '#F8FAFC' }}
                labelStyle={{ color: '#94A3B8', marginBottom: '2px' }}
                formatter={(val: any) => formatInr(Number(val))}
              />
              <Bar dataKey="revenue" fill="#16A34A" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card className="p-6">
        <h3 className="font-display text-sm font-semibold mb-4">Service popularity</h3>
        <div className="space-y-3">
          {(charts.servicePopularity || []).map((svc: any) => (
            <div key={svc.name} className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="font-medium">{svc.name}</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {svc.bookings} {svc.bookings === 1 ? 'booking' : 'bookings'} · {formatInr(svc.revenue)}
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-indigo-600 dark:bg-indigo-400 rounded-full"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round(
                        (svc.bookings /
                          Math.max(1, charts.servicePopularity[0]?.bookings || 1)) *
                          100
                      )
                    )}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-6">
        <h3 className="font-display text-sm font-semibold mb-4">Appointment status distribution</h3>
        <div className="h-64 flex items-center">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={formattedDistribution.filter((s: any) => s.count > 0)}
                dataKey="count"
                nameKey="label"
                cx="50%"
                cy="50%"
                innerRadius={48}
                outerRadius={80}
                paddingAngle={2}
              >
                {formattedDistribution
                  .filter((s: any) => s.count > 0)
                  .map((item: any) => {
                    const origIdx = formattedDistribution.findIndex((x: any) => x.status === item.status);
                    return <Cell key={item.status} fill={PIE_COLORS[origIdx % PIE_COLORS.length]} />;
                  })}
              </Pie>
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                itemStyle={{ color: '#F8FAFC' }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="space-y-1.5 text-xs shrink-0 pr-4">
            {formattedDistribution.map((item: any, idx: number) => (
              <div key={item.status} className="flex items-center justify-between gap-4">
                <span style={{ color: PIE_COLORS[idx % PIE_COLORS.length] }} className="font-medium">
                  {item.label}
                </span>
                <span className="font-mono tabular-nums">{item.count}</span>
              </div>
            ))}
          </div>
        </div>
      </Card>
    </div>
  );
}

// --- 3. Settings & Public Page Customization ---
export function BusinessSettingsView() {
  const { apiFetch } = useAuth();
  const [form, setForm] = useState<any>(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch('/api/business/settings').then((res) => {
      setForm({
        ...res.business,
        ...(res.settings || {}),
      });
    });
  }, []);

  if (!form) return <div className="text-sm text-slate-500">Loading settings...</div>;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setSaved('');
    try {
      await apiFetch('/api/business/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          name: form.name,
          businessType: form.businessType,
          description: form.description,
          email: form.email,
          phone: form.phone,
          address: form.address,
          city: form.city,
          accentColor: form.accentColor,
          minAdvanceMinutes: Number(form.minAdvanceMinutes),
          maxAdvanceDays: Number(form.maxAdvanceDays),
          bookingIntervalMinutes: Number(form.bookingIntervalMinutes),
          cancellationPolicy: form.cancellationPolicy,
          reschedulingPolicy: form.reschedulingPolicy,
          paymentRequirement: form.paymentRequirement,
          advancePaymentPercent: Number(form.advancePaymentPercent),
          customBannerText: form.customBannerText || '',
          showReviews: Boolean(form.showReviews),
        }),
      });
      setSaved('Business & booking page settings saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-3xl">
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-base font-semibold">Business profile & booking page</h2>
          <a
            href={`/book/${form.slug}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            View /book/{form.slug}
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Business name</label>
            <Input
              value={form.name || ''}
              onChange={(e) => setForm((p: any) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Category</label>
            <Select
              value={form.businessType || 'Salon'}
              onChange={(e) => setForm((p: any) => ({ ...p, businessType: e.target.value }))}
            >
              <option value="Salon">Salon</option>
              <option value="Clinic">Clinic</option>
              <option value="Gym">Gym</option>
              <option value="Consultant">Consultant</option>
              <option value="Other">Other</option>
            </Select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Description</label>
          <Textarea
            rows={3}
            value={form.description || ''}
            onChange={(e) => setForm((p: any) => ({ ...p, description: e.target.value }))}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Contact email</label>
            <Input
              type="email"
              value={form.email || ''}
              onChange={(e) => setForm((p: any) => ({ ...p, email: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Phone</label>
            <Input
              value={form.phone || ''}
              onChange={(e) => setForm((p: any) => ({ ...p, phone: e.target.value }))}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Public booking banner note</label>
          <Input
            value={form.customBannerText || ''}
            onChange={(e) => setForm((p: any) => ({ ...p, customBannerText: e.target.value }))}
            placeholder="Special welcome notice displayed on your booking page..."
          />
        </div>
      </Card>

      <Card className="p-6 space-y-4">
        <h2 className="font-display text-base font-semibold">Scheduling & payment rules</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Min notice (min)</label>
            <Input
              type="number"
              value={form.minAdvanceMinutes ?? 60}
              onChange={(e) => setForm((p: any) => ({ ...p, minAdvanceMinutes: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Max window (days)</label>
            <Input
              type="number"
              value={form.maxAdvanceDays ?? 60}
              onChange={(e) => setForm((p: any) => ({ ...p, maxAdvanceDays: e.target.value }))}
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Slot interval (min)</label>
            <Select
              value={form.bookingIntervalMinutes ?? 30}
              onChange={(e) =>
                setForm((p: any) => ({ ...p, bookingIntervalMinutes: Number(e.target.value) }))
              }
            >
              <option value={15}>15 minutes</option>
              <option value={30}>30 minutes</option>
              <option value={60}>60 minutes</option>
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium mb-1">Payment requirement</label>
            <Select
              value={form.paymentRequirement || 'OPTIONAL'}
              onChange={(e) => setForm((p: any) => ({ ...p, paymentRequirement: e.target.value }))}
            >
              <option value="OPTIONAL">Optional online or pay at venue</option>
              <option value="FULL">Full online payment required</option>
              <option value="ADVANCE">Advance deposit required</option>
              <option value="PAY_LATER">Pay at venue only</option>
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Advance deposit (%)</label>
            <Input
              type="number"
              min={10}
              max={100}
              value={form.advancePaymentPercent ?? 25}
              onChange={(e) => setForm((p: any) => ({ ...p, advancePaymentPercent: e.target.value }))}
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">Cancellation policy</label>
          <Input
            value={form.cancellationPolicy || ''}
            onChange={(e) => setForm((p: any) => ({ ...p, cancellationPolicy: e.target.value }))}
          />
        </div>
        <div>
          <label className="block text-xs font-medium mb-1">Rescheduling policy</label>
          <Input
            value={form.reschedulingPolicy || ''}
            onChange={(e) => setForm((p: any) => ({ ...p, reschedulingPolicy: e.target.value }))}
          />
        </div>
      </Card>

      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">{saved}</span>
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving...' : 'Save settings'}
        </Button>
      </div>
    </form>
  );
}

// --- 4. Subscription & SaaS Billing ---
export function BusinessSubscriptionView() {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<any>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [msg, setMsg] = useState('');

  const load = async () => {
    const res = await apiFetch('/api/business/subscription');
    setData(res);
  };

  useEffect(() => {
    load();
  }, []);

  const handleSwitchPlan = async (planId: number) => {
    setBusyId(planId);
    setMsg('');
    try {
      await apiFetch('/api/business/subscription/change', {
        method: 'POST',
        body: JSON.stringify({ planId }),
      });
      setMsg('Subscription updated and receipt recorded.');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  if (!data) return <div className="text-sm text-slate-500">Loading subscription...</div>;

  const { currentPlan, subscription, plans, usage, billingHistory } = data;

  return (
    <div className="space-y-8">
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs text-slate-500">Current plan</div>
            <h2 className="font-display text-2xl font-bold mt-0.5">
              {currentPlan?.name || 'No plan'}
            </h2>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
              <StatusLabel status={subscription?.status || 'ACTIVE'} />
              <span aria-hidden="true">·</span>
              <span className="font-mono">{formatInr(currentPlan?.priceInr || 0)} / month</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-6 text-right">
            <div>
              <div className="text-xs text-slate-500">Bookings (mo)</div>
              <div className="font-mono tabular-nums text-base font-bold mt-0.5">
                {usage.bookingsThisMonth} / {currentPlan?.maxBookingsPerMonth ?? '∞'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Active services</div>
              <div className="font-mono tabular-nums text-base font-bold mt-0.5">
                {usage.services} / {currentPlan?.maxServices ?? '∞'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Active staff</div>
              <div className="font-mono tabular-nums text-base font-bold mt-0.5">
                {usage.staff} / {currentPlan?.maxStaff ?? '∞'}
              </div>
            </div>
          </div>
        </div>
      </Card>

      {msg && (
        <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-700 dark:text-emerald-300">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {(plans || []).map((plan: any) => {
          const isCurrent = plan.id === currentPlan?.id;
          return (
            <Card
              key={plan.id}
              className={`p-6 flex flex-col ${
                isCurrent ? 'border-indigo-500 dark:border-indigo-400' : ''
              }`}
            >
              <h3 className="font-display text-lg font-bold">{plan.name}</h3>
              <div className="font-mono tabular-nums text-2xl font-bold mt-2">
                {formatInr(plan.priceInr)}
                <span className="text-xs font-sans font-normal text-slate-500"> / mo</span>
              </div>
              <ul className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-400 flex-1">
                {(plan.features || []).map((f: string) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <Button
                className="mt-6 w-full"
                variant={isCurrent ? 'outline' : 'primary'}
                disabled={isCurrent || busyId === plan.id}
                onClick={() => handleSwitchPlan(plan.id)}
              >
                {isCurrent
                  ? 'Current plan'
                  : busyId === plan.id
                    ? 'Switching...'
                    : `Switch to ${plan.name}`}
              </Button>
            </Card>
          );
        })}
      </div>

      <Card className="overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
          Billing history
        </div>
        {billingHistory?.length ? (
          <table className="w-full text-sm text-left">
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {billingHistory.map((item: any) => (
                <tr key={item.id}>
                  <td className="py-3 px-5 font-mono text-xs">{item.receiptNumber}</td>
                  <td className="py-3 px-5 text-xs text-slate-500">
                    {new Date(item.createdAt).toLocaleDateString('en-IN')}
                  </td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold">
                    {formatInr(item.amountInr)}
                  </td>
                  <td className="py-3 px-5 text-right">
                    <StatusLabel status={item.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="p-6 text-xs text-slate-500">No invoices generated yet.</div>
        )}
      </Card>
    </div>
  );
}
