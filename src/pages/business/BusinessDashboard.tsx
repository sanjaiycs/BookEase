import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  Briefcase,
  Calendar,
  CalendarClock,
  Check,
  ClipboardList,
  Clock,
  Coffee,
  Copy,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  Settings,
  Sparkles,
  Users,
  UserSquare2,
} from 'lucide-react';
import { DashboardShell, type NavItem } from '../../components/DashboardShell';
import { Button, Card, StatusLabel } from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { useRouter } from '../../lib/router';
import { formatInr, formatShortDate } from '../../lib/cn';
import { formatTimeDisplay } from '../../lib/scheduling';
import { BusinessAppointmentsView } from './BusinessAppointmentsCalendar';
import {
  BusinessAvailabilityView,
  BusinessCustomersView,
  BusinessServicesView,
  BusinessStaffView,
} from './BusinessOperationsViews';
import {
  BusinessAnalyticsView,
  BusinessPaymentsView,
  BusinessSettingsView,
  BusinessSubscriptionView,
} from './BusinessFinanceSettingsViews';
import { DonateContent } from '../DonatePage';

const BUSINESS_NAV: NavItem[] = [
  { label: 'Overview', path: '/dashboard', icon: LayoutDashboard },
  { label: 'Calendar', path: '/dashboard/calendar', icon: Calendar },
  { label: 'Appointments', path: '/dashboard/appointments', icon: ClipboardList },
  { label: 'Services', path: '/dashboard/services', icon: Briefcase },
  { label: 'Staff', path: '/dashboard/staff', icon: UserSquare2 },
  { label: 'Customers', path: '/dashboard/customers', icon: Users },
  { label: 'Availability', path: '/dashboard/availability', icon: Clock },
  { label: 'Payments', path: '/dashboard/payments', icon: CreditCard },
  { label: 'Analytics', path: '/dashboard/analytics', icon: BarChart3 },
  { label: 'Settings', path: '/dashboard/settings', icon: Settings },
  { label: 'Subscription', path: '/dashboard/subscription', icon: Sparkles },
  { label: 'Donate', path: '/dashboard/donate', icon: Coffee },
];

export function BusinessDashboard() {
  const { pathname, navigate } = useRouter();
  const { user, businesses, activeBusinessId, apiFetch } = useAuth();
  const [overview, setOverview] = useState<any>(null);
  const [error, setError] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (!user) return;
    setError('');
    apiFetch('/api/business/overview')
      .then((res) => setOverview(res))
      .catch((err) => setError(err.message));
  }, [user, activeBusinessId, pathname]);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#090D16] p-6">
        <Card className="p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-display text-xl font-bold">Business Admin access required</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Sign in with a business account to manage your appointments, staff, and booking page.
          </p>
          <Button onClick={() => navigate('/login')}>Sign in</Button>
        </Card>
      </div>
    );
  }

  if (error && error.includes('onboarding')) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#090D16] p-6">
        <Card className="p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-display text-xl font-bold">Complete business setup</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Register your business profile, services, and working hours to activate your dashboard.
          </p>
          <Button onClick={() => navigate('/onboarding')}>Start 5-step onboarding</Button>
        </Card>
      </div>
    );
  }

  const biz = overview?.business || businesses[0];

  const renderSection = () => {
    if (pathname === '/dashboard/calendar') {
      return <BusinessAppointmentsView defaultView="week" />;
    }
    if (pathname === '/dashboard/appointments') {
      return <BusinessAppointmentsView defaultView="list" />;
    }
    if (pathname === '/dashboard/services') {
      return <BusinessServicesView />;
    }
    if (pathname === '/dashboard/staff') {
      return <BusinessStaffView />;
    }
    if (pathname === '/dashboard/customers') {
      return <BusinessCustomersView />;
    }
    if (pathname === '/dashboard/availability') {
      return <BusinessAvailabilityView />;
    }
    if (pathname === '/dashboard/payments') {
      return <BusinessPaymentsView />;
    }
    if (pathname === '/dashboard/analytics') {
      return <BusinessAnalyticsView overview={overview} />;
    }
    if (pathname === '/dashboard/settings') {
      return <BusinessSettingsView />;
    }
    if (pathname === '/dashboard/subscription') {
      return <BusinessSubscriptionView />;
    }
    if (pathname === '/dashboard/donate') {
      return <DonateContent embedded returnPath="/dashboard" />;
    }

    // Default: Overview
    if (!overview) {
      return (
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-24 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          ))}
        </div>
      );
    }

    const { kpis, upcomingAppointments, recentCustomers, recentTransactions } = overview;

    return (
      <div className="space-y-8">
        {/* 6 Overview KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {[
            { label: 'Total appointments', value: String(kpis.totalAppointments) },
            { label: "Today's bookings", value: String(kpis.todayAppointments) },
            { label: 'Upcoming', value: String(kpis.upcomingCount) },
            { label: 'Total customers', value: String(kpis.totalCustomers) },
            { label: 'Monthly revenue', value: formatInr(kpis.monthlyRevenue) },
            { label: 'Cancellation rate', value: `${kpis.cancellationRate}%` },
          ].map((card) => (
            <Card key={card.label} className="p-4">
              <div className="text-xs text-slate-500 dark:text-slate-400">{card.label}</div>
              <div className="font-mono tabular-nums text-xl font-bold text-slate-900 dark:text-white mt-1.5">
                {card.value}
              </div>
            </Card>
          ))}
        </div>

        {/* Quick Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Button size="sm" onClick={() => navigate('/dashboard/appointments')}>
            <CalendarClock className="w-3.5 h-3.5" />
            Create booking
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('/dashboard/services')}>
            Add service
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('/dashboard/staff')}>
            Add staff
          </Button>
          <Button size="sm" variant="outline" onClick={() => navigate('/dashboard/availability')}>
            Manage availability
          </Button>
        </div>

        {/* Charts */}
        <BusinessAnalyticsView overview={overview} />

        {/* Operational Tables */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-7 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold">Upcoming appointments</h2>
              <button
                type="button"
                onClick={() => navigate('/dashboard/appointments')}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                View all
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {upcomingAppointments.length === 0 ? (
                <div className="p-5 text-xs text-slate-500">No upcoming appointments scheduled.</div>
              ) : (
                upcomingAppointments.map((a: any) => (
                  <div key={a.id} className="px-5 py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{a.customerName}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {a.serviceName} · {a.staffName}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono tabular-nums text-xs font-medium">
                        {formatShortDate(a.date)} · {formatTimeDisplay(a.startTime)}
                      </div>
                      <StatusLabel status={a.status} />
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>

          <div className="lg:col-span-5 space-y-6">
            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold">Recent customers</h2>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard/customers')}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  CRM
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentCustomers.map((c: any) => (
                  <div key={c.id} className="px-5 py-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{c.name}</div>
                      <div className="text-xs text-slate-500 truncate">{c.email}</div>
                    </div>
                    <div className="font-mono tabular-nums text-xs font-semibold shrink-0">
                      {formatInr(c.totalSpentInr)}
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <Card className="overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold">Recent transactions</h2>
                <button
                  type="button"
                  onClick={() => navigate('/dashboard/payments')}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Ledger
                </button>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentTransactions.map((p: any) => (
                  <div key={p.id} className="px-5 py-3 flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-600 dark:text-slate-400">
                      {p.receiptNumber}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums font-semibold">
                        {formatInr(p.amountInr)}
                      </span>
                      <StatusLabel status={p.status} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      </div>
    );
  };

  return (
    <DashboardShell
      portalTitle={biz?.name || 'Business Workspace'}
      subtitle={biz?.slug ? `/book/${biz.slug}` : 'Business Admin'}
      navItems={BUSINESS_NAV}
      headerActions={
        <>
          {biz?.slug && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  navigator.clipboard?.writeText(`${window.location.origin}/book/${biz.slug}`).catch(() => {});
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
              >
                {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedLink ? 'Copied URL' : 'Copy link'}</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate(`/book/${biz.slug}`)}
              >
                Public page
                <ExternalLink className="w-3.5 h-3.5" />
              </Button>
            </>
          )}
          {user.role === 'SUPER_ADMIN' && (
            <Button size="sm" variant="ghost" onClick={() => navigate('/admin')}>
              Super Admin
            </Button>
          )}
        </>
      }
    >
      {renderSection()}
    </DashboardShell>
  );
}
