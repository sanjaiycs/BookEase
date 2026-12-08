import React, { useEffect, useState } from 'react';
import {
  Building2,
  Coffee,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  RefreshCw,
  Settings,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import { Button, Card, Input, Select, StatusLabel } from '../components/ui/primitives';
import { useAuth } from '../lib/auth-context';
import { useRouter } from '../lib/router';
import { formatInr } from '../lib/cn';
import { DonateContent } from './DonatePage';

const ADMIN_NAV: NavItem[] = [
  { label: 'Platform Overview', path: '/admin', icon: LayoutDashboard },
  { label: 'Businesses', path: '/admin/businesses', icon: Building2 },
  { label: 'Users', path: '/admin/users', icon: Users },
  { label: 'Subscriptions', path: '/admin/subscriptions', icon: Sparkles },
  { label: 'Payments', path: '/admin/payments', icon: CreditCard },
  { label: 'Platform Settings', path: '/admin/settings', icon: Settings },
  { label: 'Donate', path: '/admin/donate', icon: Coffee },
];

export function SuperAdminDashboard() {
  const { pathname, navigate } = useRouter();
  const { user, apiFetch, setActiveBusinessId } = useAuth();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [planEdits, setPlanEdits] = useState<Record<number, { priceInr: number; maxBookingsPerMonth: string }>>({});

  const load = async () => {
    try {
      const res = await apiFetch('/api/admin/overview');
      setData(res);
      const map: Record<number, { priceInr: number; maxBookingsPerMonth: string }> = {};
      for (const p of res.plans || []) {
        map[p.id] = {
          priceInr: p.priceInr,
          maxBookingsPerMonth: p.maxBookingsPerMonth ? String(p.maxBookingsPerMonth) : '',
        };
      }
      setPlanEdits(map);
    } catch (err: any) {
      setError(err.message || 'Unable to load Super Admin overview.');
    }
  };

  useEffect(() => {
    if (user?.role === 'SUPER_ADMIN') {
      load();
    }
  }, [user]);

  if (!user || user.role !== 'SUPER_ADMIN') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#090D16] p-6">
        <Card className="p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-display text-xl font-bold">Super Admin access required</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sign in with a platform administrator account to manage businesses, plans, and platform analytics.
          </p>
          <Button onClick={() => navigate('/login')}>Sign in as Admin</Button>
        </Card>
      </div>
    );
  }

  const handleBusinessStatus = async (id: number, status: string) => {
    setNotice('');
    await apiFetch(`/api/admin/businesses/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    setNotice(`Business status updated to ${status}.`);
    await load();
  };

  const handleUserUpdate = async (id: number, patch: { role?: string; isActive?: boolean }) => {
    setNotice('');
    await apiFetch(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    setNotice('User account updated.');
    await load();
  };

  const handleSavePlan = async (planId: number) => {
    const edit = planEdits[planId];
    if (!edit) return;
    setNotice('');
    await apiFetch(`/api/admin/plans/${planId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        priceInr: Number(edit.priceInr),
        maxBookingsPerMonth: edit.maxBookingsPerMonth ? Number(edit.maxBookingsPerMonth) : null,
      }),
    });
    setNotice('Subscription plan pricing updated globally.');
    await load();
  };

  const handleRunMaintenance = async () => {
    const res = await apiFetch('/api/admin/run-maintenance', { method: 'POST' });
    setNotice(
      `Scheduled sweep finished: ${res.releasedHolds} unpaid hold(s) released, ${res.remindersSent} reminder(s) sent.`
    );
  };

  const renderBody = () => {
    if (pathname === '/admin/donate') {
      return <DonateContent embedded returnPath="/admin" />;
    }
    if (error) {
      return <Card className="p-6 text-sm text-rose-600">{error}</Card>;
    }
    if (!data) {
      return <div className="text-sm text-slate-500">Loading platform telemetry...</div>;
    }

    if (pathname === '/admin/businesses') {
      return (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Business</th>
                  <th className="py-3 px-4">Category & City</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4 text-right">Bookings</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.businesses.map((b: any) => (
                  <tr key={b.id}>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold">{b.name}</div>
                      <div className="font-mono text-xs text-slate-500">/book/{b.slug}</div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-400">
                      {b.businessType} · {b.city || 'India'}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="font-medium">{b.planName}</div>
                      <StatusLabel status={b.subscriptionStatus} />
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold">
                      {b.totalBookings}
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusLabel status={b.status} />
                    </td>
                    <td className="py-3.5 px-4 text-right space-x-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setActiveBusinessId(b.id);
                          navigate('/dashboard');
                        }}
                      >
                        Inspect
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate(`/book/${b.slug}`)}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Button>
                      {b.status !== 'ACTIVE' ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleBusinessStatus(b.id, 'ACTIVE')}
                        >
                          Activate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleBusinessStatus(b.id, 'SUSPENDED')}
                        >
                          Suspend
                        </Button>
                      )}
                      {b.status !== 'DEACTIVATED' && (
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => handleBusinessStatus(b.id, 'DEACTIVATED')}
                        >
                          Deactivate
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      );
    }

    if (pathname === '/admin/users') {
      return (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {data.users.map((u: any) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-medium">{u.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{u.email}</td>
                    <td className="py-3 px-4">
                      <Select
                        aria-label={`Change role for ${u.name}`}
                        className="h-8 w-40 text-xs"
                        value={u.role}
                        onChange={(e) => handleUserUpdate(u.id, { role: e.target.value })}
                      >
                        <option value="CUSTOMER">Customer</option>
                        <option value="BUSINESS_ADMIN">Business Admin</option>
                        <option value="SUPER_ADMIN">Super Admin</option>
                      </Select>
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={u.isActive ? 'ACTIVE' : 'SUSPENDED'} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleUserUpdate(u.id, { isActive: !u.isActive })}
                      >
                        {u.isActive ? 'Suspend' : 'Reactivate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      );
    }

    if (pathname === '/admin/subscriptions') {
      return (
        <div className="space-y-6">
          <div>
            <h2 className="font-display text-base font-semibold">Configurable subscription plans</h2>
            <p className="text-xs text-slate-500">
              Changes immediately update public pricing pages and tenant quota enforcement.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {data.plans.map((plan: any) => (
              <Card key={plan.id} className="p-5 space-y-4">
                <div>
                  <h3 className="font-display text-lg font-bold">{plan.name}</h3>
                  <p className="text-xs text-slate-500">{plan.tagline}</p>
                </div>
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor={`plan-price-${plan.id}`}
                      className="block text-xs font-medium mb-1"
                    >
                      Monthly price (INR)
                    </label>
                    <Input
                      id={`plan-price-${plan.id}`}
                      type="number"
                      value={planEdits[plan.id]?.priceInr ?? plan.priceInr}
                      onChange={(e) =>
                        setPlanEdits((prev) => ({
                          ...prev,
                          [plan.id]: {
                            ...prev[plan.id],
                            priceInr: Number(e.target.value),
                          },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label
                      htmlFor={`plan-limit-${plan.id}`}
                      className="block text-xs font-medium mb-1"
                    >
                      Max bookings / month (blank = unlimited)
                    </label>
                    <Input
                      id={`plan-limit-${plan.id}`}
                      type="number"
                      value={planEdits[plan.id]?.maxBookingsPerMonth ?? ''}
                      onChange={(e) =>
                        setPlanEdits((prev) => ({
                          ...prev,
                          [plan.id]: {
                            ...prev[plan.id],
                            maxBookingsPerMonth: e.target.value,
                          },
                        }))
                      }
                      placeholder="Unlimited"
                    />
                  </div>
                </div>
                <Button size="sm" className="w-full" onClick={() => handleSavePlan(plan.id)}>
                  Save {plan.name} pricing
                </Button>
              </Card>
            ))}
          </div>

          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
              Active tenant subscriptions
            </div>
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-3 px-5">Business</th>
                  <th className="py-3 px-5">Plan</th>
                  <th className="py-3 px-5">Status</th>
                  <th className="py-3 px-5 text-right">MRR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.subscriptions.map((s: any) => (
                  <tr key={s.id}>
                    <td className="py-3 px-5 font-medium">{s.businessName}</td>
                    <td className="py-3 px-5 text-xs">{s.planName}</td>
                    <td className="py-3 px-5">
                      <StatusLabel status={s.status} />
                    </td>
                    <td className="py-3 px-5 text-right font-mono tabular-nums font-semibold">
                      {formatInr(s.priceInr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      );
    }

    if (pathname === '/admin/payments') {
      return (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                  <th className="py-3 px-4">Receipt</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Provider</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {data.payments.map((p: any) => (
                  <tr key={p.id}>
                    <td className="py-3 px-4 font-mono text-xs">{p.receiptNumber}</td>
                    <td className="py-3 px-4 text-xs">{p.paymentMode}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">{p.provider}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      {formatInr(p.amountInr)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      );
    }

    if (pathname === '/admin/settings') {
      return (
        <div className="space-y-6 max-w-3xl">
          <Card className="p-6 space-y-4">
            <h2 className="font-display text-base font-semibold">Background scheduling worker</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              BookEase runs an automated server sweep every 15 minutes to release expired unpaid reservation holds and dispatch 24-hour email reminders via Resend. You can trigger a sweep manually below.
            </p>
            <Button size="sm" variant="outline" onClick={handleRunMaintenance}>
              <RefreshCw className="w-3.5 h-3.5" />
              Run maintenance sweep now
            </Button>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 text-sm font-semibold">
              Administrative audit log
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.auditLogs.map((log: any) => (
                <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                      {log.action}
                    </span>
                    <span className="text-slate-500 ml-2">by {log.actorEmail}</span>
                  </div>
                  <span className="font-mono text-slate-400">
                    {new Date(log.createdAt).toLocaleString('en-IN')}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      );
    }

    // Platform Overview
    const { kpis, businessTypeBreakdown } = data;
    return (
      <div className="space-y-8">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {[
            { label: 'Total businesses', value: String(kpis.totalBusinesses) },
            { label: 'Active tenants', value: String(kpis.activeBusinesses) },
            { label: 'Platform users', value: String(kpis.totalUsers) },
            { label: 'Total bookings', value: String(kpis.totalBookings) },
            { label: 'Subscription MRR', value: formatInr(kpis.subscriptionMrr) },
            { label: 'Processed GMV', value: formatInr(kpis.totalBookingVolume) },
          ].map((k) => (
            <Card key={k.label} className="p-4">
              <div className="text-xs text-slate-500">{k.label}</div>
              <div className="font-mono tabular-nums text-xl font-bold mt-1.5">{k.value}</div>
            </Card>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-6 p-6">
            <h2 className="font-display text-sm font-semibold mb-4">Tenants by industry</h2>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={businessTypeBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" opacity={0.4} />
                  <XAxis dataKey="type" tick={{ fontSize: 12 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0F172A',
                      border: '1px solid #1E293B',
                      borderRadius: '8px',
                      color: '#F8FAFC',
                      fontSize: '12px',
                    }}
                    itemStyle={{ color: '#F8FAFC' }}
                    labelStyle={{ color: '#94A3B8', marginBottom: '2px' }}
                  />
                  <Bar dataKey="count" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card className="lg:col-span-6 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold">Registered businesses</h2>
              <button
                type="button"
                onClick={() => navigate('/admin/businesses')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                Manage all
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.businesses.map((b: any) => (
                <div key={b.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold">{b.name}</div>
                    <div className="text-xs text-slate-500">
                      {b.businessType} · {b.planName} · {b.totalBookings}{' '}
                      {b.totalBookings === 1 ? 'booking' : 'bookings'}
                    </div>
                  </div>
                  <StatusLabel status={b.status} />
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    );
  };

  return (
    <DashboardShell
      portalTitle="BookEase Platform"
      subtitle="Super Admin Console"
      navItems={ADMIN_NAV}
      headerActions={
        <Button size="sm" variant="outline" onClick={() => navigate('/')}>
          View storefront
        </Button>
      }
    >
      {notice && (
        <div className="mb-5 p-3.5 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/30 text-xs text-indigo-800 dark:text-indigo-200">
          {notice}
        </div>
      )}
      {renderBody()}
    </DashboardShell>
  );
}
