import React, { useEffect, useState } from 'react';
import { Calendar, Coffee, History, Settings, User } from 'lucide-react';
import { DashboardShell, type NavItem } from '../components/DashboardShell';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Modal,
  Select,
  StatusLabel,
} from '../components/ui/primitives';
import { useAuth } from '../lib/auth-context';
import { useRouter } from '../lib/router';
import { formatFullDate, formatInr, getTodayDateString } from '../lib/cn';
import { formatTimeDisplay } from '../lib/scheduling';
import { DonateContent } from './DonatePage';

const CUSTOMER_NAV: NavItem[] = [
  { label: 'My Appointments', path: '/customer', icon: Calendar },
  { label: 'Booking History', path: '/customer/history', icon: History },
  { label: 'Profile', path: '/customer/profile', icon: User },
  { label: 'Account Settings', path: '/customer/settings', icon: Settings },
  { label: 'Donate', path: '/customer/donate', icon: Coffee },
];

export function CustomerDashboard() {
  const { pathname, navigate } = useRouter();
  const { user, apiFetch, refreshSession } = useAuth();
  const [appointments, setAppointments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Reschedule modal with live slot availability
  const [rescheduleTarget, setRescheduleTarget] = useState<any>(null);
  const [newDate, setNewDate] = useState('');
  const [newTime, setNewTime] = useState('');
  const [rescheduleSlots, setRescheduleSlots] = useState<Array<{ startTime: string; endTime: string }>>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [rescheduleError, setRescheduleError] = useState('');
  const [busy, setBusy] = useState(false);

  // Profile form
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [timezone, setTimezone] = useState(user?.timezone || 'Asia/Kolkata');

  useEffect(() => {
    if (!rescheduleTarget || !newDate) {
      setRescheduleSlots([]);
      return;
    }
    setSlotsLoading(true);
    setRescheduleError('');
    const params = new URLSearchParams({
      serviceId: String(rescheduleTarget.serviceId),
      date: newDate,
    });
    if (rescheduleTarget.staffId) {
      params.set('staffId', String(rescheduleTarget.staffId));
    }
    fetch(`/api/public/businesses/${encodeURIComponent(rescheduleTarget.businessSlug)}/slots?${params.toString()}`)
      .then((r) => r.json())
      .then((res) => {
        const list = res.slots || [];
        setRescheduleSlots(list);
        if (list.length > 0 && !list.some((s: any) => s.startTime === newTime)) {
          setNewTime(list[0].startTime);
        } else if (list.length === 0) {
          setNewTime('');
        }
      })
      .catch(() => {
        setRescheduleSlots([]);
      })
      .finally(() => setSlotsLoading(false));
  }, [rescheduleTarget, newDate]);

  const loadBookings = async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/customer/appointments');
      setAppointments(res.appointments || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user) {
      setName(user.name || '');
      setPhone(user.phone || '');
      setTimezone(user.timezone || 'Asia/Kolkata');
      loadBookings();
    }
  }, [user]);

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#090D16] p-6">
        <Card className="p-8 max-w-md w-full text-center space-y-4">
          <h1 className="font-display text-xl font-bold">Sign in to view your bookings</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Access upcoming appointments, reschedule visits, and download receipts.
          </p>
          <Button onClick={() => navigate('/login')}>Sign in</Button>
        </Card>
      </div>
    );
  }

  const today = getTodayDateString(0);
  const upcoming = appointments.filter(
    (a) => a.date >= today && ['PENDING', 'CONFIRMED'].includes(a.status)
  );
  const history = appointments.filter(
    (a) => a.date < today || ['COMPLETED', 'CANCELLED', 'NO_SHOW'].includes(a.status)
  );

  const handleCancel = async (id: number) => {
    setBusy(true);
    setNotice('');
    setErrorMsg('');
    try {
      await apiFetch(`/api/customer/appointments/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled via customer portal' }),
      });
      setNotice('Your appointment has been cancelled and a confirmation email was issued.');
      await loadBookings();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not cancel this appointment.');
    } finally {
      setBusy(false);
    }
  };

  const handleReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget) return;
    if (!newDate || !newTime) {
      setRescheduleError('Please select a date and an available time slot.');
      return;
    }
    setBusy(true);
    setNotice('');
    setRescheduleError('');
    try {
      await apiFetch(`/api/customer/appointments/${rescheduleTarget.id}/reschedule`, {
        method: 'POST',
        body: JSON.stringify({ date: newDate, startTime: newTime }),
      });
      setRescheduleTarget(null);
      setNotice('Your appointment has been rescheduled.');
      await loadBookings();
    } catch (err: any) {
      setRescheduleError(err?.message || 'Selected slot is no longer available.');
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice('');
    setErrorMsg('');
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name, phone, timezone }),
      });
      await refreshSession();
      setNotice('Profile updated successfully.');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not save profile changes.');
    } finally {
      setBusy(false);
    }
  };

  const renderAppointmentList = (items: any[], allowActions: boolean) => {
    if (loading) {
      return <div className="text-sm text-slate-500">Loading your appointments...</div>;
    }
    if (items.length === 0) {
      return (
        <EmptyState
          title={allowActions ? 'No upcoming appointments' : 'No past appointments yet'}
          description="Browse businesses on BookEase to book your next visit."
          action={<Button onClick={() => navigate('/book/urban-salon')}>Explore Urban Salon</Button>}
        />
      );
    }

    return (
      <div className="space-y-4">
        {items.map((a) => (
          <Card key={a.id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs text-slate-500 flex items-center gap-2">
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {a.businessName}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{a.referenceCode}</span>
                <span aria-hidden="true">·</span>
                <StatusLabel status={a.status} />
              </div>
              <h3 className="font-display text-base font-semibold">{a.serviceName}</h3>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                {formatFullDate(a.date)} ·{' '}
                <span className="font-mono tabular-nums">
                  {formatTimeDisplay(a.startTime)} – {formatTimeDisplay(a.endTime)}
                </span>{' '}
                with {a.staffName}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <div className="text-right mr-2">
                <div className="font-mono tabular-nums text-sm font-bold">
                  {formatInr(a.priceInr)}
                </div>
                <StatusLabel status={a.paymentStatus} />
              </div>

              <Button
                size="sm"
                variant="ghost"
                onClick={() => navigate(`/book/${a.businessSlug}/confirmation/${a.referenceCode}`)}
              >
                Receipt
              </Button>

              {allowActions && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setRescheduleTarget(a);
                      setNewDate(a.date);
                      setNewTime(a.startTime);
                    }}
                  >
                    Reschedule
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() => handleCancel(a.id)}
                  >
                    Cancel
                  </Button>
                </>
              )}
            </div>
          </Card>
        ))}
      </div>
    );
  };

  return (
    <DashboardShell
      portalTitle="Customer Portal"
      subtitle={user.email}
      navItems={CUSTOMER_NAV}
      headerActions={
        <Button size="sm" onClick={() => navigate('/book/urban-salon')}>
          Book appointment
        </Button>
      }
    >
      {notice && (
        <div
          role="status"
          className="mb-5 p-3.5 rounded-[5px] border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-medium text-emerald-800 dark:text-emerald-200"
        >
          {notice}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="mb-5 p-3.5 rounded-[5px] border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-800 dark:text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      {pathname === '/customer/donate' ? (
        <DonateContent embedded returnPath="/customer" />
      ) : pathname === '/customer/history' ? (
        renderAppointmentList(history, false)
      ) : pathname === '/customer/profile' || pathname === '/customer/settings' ? (
        <Card className="p-6 max-w-xl">
          <h2 className="font-display text-base font-semibold mb-4">
            {pathname === '/customer/profile' ? 'Personal profile' : 'Account preferences'}
          </h2>
          <form onSubmit={handleProfileSave} className="space-y-4">
            <div>
              <label htmlFor="cust-name" className="block text-xs font-medium mb-1">
                Full name
              </label>
              <Input id="cust-name" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label htmlFor="cust-email" className="block text-xs font-medium mb-1">
                Email address
              </label>
              <Input id="cust-email" value={user.email} disabled />
            </div>
            <div>
              <label htmlFor="cust-phone" className="block text-xs font-medium mb-1">
                Mobile number
              </label>
              <Input id="cust-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
            </div>
            <div>
              <label htmlFor="cust-tz" className="block text-xs font-medium mb-1">
                Preferred timezone
              </label>
              <Select id="cust-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)}>
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="Asia/Singapore">Asia/Singapore (SGT)</option>
                <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                <option value="Europe/London">Europe/London (GMT)</option>
                <option value="America/New_York">America/New_York (EST)</option>
              </Select>
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving...' : 'Save changes'}
            </Button>
          </form>
        </Card>
      ) : (
        renderAppointmentList(upcoming, true)
      )}

      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={() => {
          setRescheduleTarget(null);
          setRescheduleError('');
        }}
        title="Reschedule appointment"
        description={
          rescheduleTarget
            ? `${rescheduleTarget.serviceName} at ${rescheduleTarget.businessName}`
            : ''
        }
      >
        <form onSubmit={handleReschedule} className="space-y-4">
          <div>
            <label htmlFor="reschedule-date" className="block text-xs font-semibold mb-1.5">
              Select new date
            </label>
            <Input
              id="reschedule-date"
              type="date"
              min={today}
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
            />
          </div>

          <div>
            <div className="block text-xs font-semibold mb-1.5">Available time slots</div>
            {slotsLoading ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-9 rounded-[5px] bg-slate-200 dark:bg-slate-800 animate-pulse" />
                ))}
              </div>
            ) : rescheduleSlots.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300 py-3">
                No available slots on this date. Choose another date above.
              </p>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto py-1">
                {rescheduleSlots.map((slot) => (
                  <button
                    key={slot.startTime}
                    type="button"
                    onClick={() => setNewTime(slot.startTime)}
                    className={`btn-3d h-9 px-2 rounded-[5px] text-xs font-mono tabular-nums font-semibold ${
                      newTime === slot.startTime ? 'btn-3d-primary' : 'btn-3d-outline'
                    }`}
                  >
                    {formatTimeDisplay(slot.startTime)}
                  </button>
                ))}
              </div>
            )}
          </div>

          {rescheduleError && (
            <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-400">
              {rescheduleError}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setRescheduleTarget(null);
                setRescheduleError('');
              }}
            >
              Close
            </Button>
            <Button type="submit" disabled={busy || !newTime}>
              {busy ? 'Updating...' : 'Confirm new time'}
            </Button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
