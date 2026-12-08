import React, { useEffect, useMemo, useState } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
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
import {
  DAY_SHORT,
  formatInr,
  formatShortDate,
  getTodayDateString,
} from '../../lib/cn';
import { formatTimeDisplay } from '../../lib/scheduling';

const STATUS_CARD_STYLE: Record<string, string> = {
  CONFIRMED: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200',
  PENDING: 'bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200',
  COMPLETED: 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200',
  CANCELLED: 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200',
  NO_SHOW: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300',
};

export function BusinessAppointmentsView({ defaultView = 'list' }: { defaultView?: 'day' | 'week' | 'month' | 'list' }) {
  const { apiFetch } = useAuth();
  const [appointments, setAppointments] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month' | 'list'>(defaultView);
  const [focusDate, setFocusDate] = useState<string>(() => getTodayDateString(0));
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [search, setSearch] = useState('');

  // Detail / Manage modal
  const [selectedAppt, setSelectedAppt] = useState<any>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [successNotice, setSuccessNotice] = useState('');

  // Create Appointment modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newAppt, setNewAppt] = useState({
    serviceId: '',
    staffId: '',
    date: getTodayDateString(1),
    startTime: '10:00',
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    internalNotes: '',
  });
  const [createError, setCreateError] = useState('');

  useEffect(() => {
    setViewMode(defaultView);
  }, [defaultView]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [aRes, sRes, stRes] = await Promise.all([
        apiFetch('/api/business/appointments'),
        apiFetch('/api/business/services'),
        apiFetch('/api/business/staff'),
      ]);
      setAppointments(aRes.appointments || []);
      setServices(sRes.services || []);
      setStaff(stRes.staff || []);
      if (sRes.services?.[0] && !newAppt.serviceId) {
        setNewAppt((p) => ({
          ...p,
          serviceId: String(sRes.services[0].id),
          staffId: stRes.staff?.[0] ? String(stRes.staff[0].id) : '',
        }));
      }
    } catch (err) {
      console.error('Failed to load appointments:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    return appointments.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          a.customerName.toLowerCase().includes(q) ||
          a.customerEmail.toLowerCase().includes(q) ||
          a.referenceCode.toLowerCase().includes(q) ||
          a.serviceName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [appointments, statusFilter, search]);

  const shiftFocusDate = (days: number) => {
    const [y, m, d] = focusDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    setFocusDate(dt.toISOString().slice(0, 10));
  };

  const weekDates = useMemo(() => {
    const [y, m, d] = focusDate.split('-').map(Number);
    const base = new Date(Date.UTC(y, m - 1, d));
    const dayOfWeek = base.getUTCDay();
    const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    return Array.from({ length: 7 }, (_, idx) => {
      const dt = new Date(Date.UTC(y, m - 1, d + mondayOffset + idx));
      return {
        iso: dt.toISOString().slice(0, 10),
        label: DAY_SHORT[dt.getUTCDay()],
        dayNum: dt.getUTCDate(),
      };
    });
  }, [focusDate]);

  const monthCells = useMemo(() => {
    const [y, m] = focusDate.split('-').map(Number);
    const first = new Date(Date.UTC(y, m - 1, 1));
    const startWeekday = first.getUTCDay();
    const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) cells.push({ iso: null, dayNum: null });
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
        dayNum: d,
      });
    }
    return cells;
  }, [focusDate]);

  const openManageModal = (appt: any) => {
    setSelectedAppt(appt);
    setNoteDraft(appt.internalNotes || '');
    setRescheduleDate(appt.date);
    setRescheduleTime(appt.startTime);
    setActionError('');
  };

  const updateAppt = async (patch: Record<string, unknown>) => {
    if (!selectedAppt) return;
    setActionBusy(true);
    setActionError('');
    try {
      await apiFetch(`/api/business/appointments/${selectedAppt.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await loadData();
      setSelectedAppt(null);
      setSuccessNotice('Appointment updated.');
    } catch (err: any) {
      setActionError(err.message || 'Could not update appointment.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    setSuccessNotice('');
    setActionBusy(true);
    try {
      await apiFetch('/api/business/appointments', {
        method: 'POST',
        body: JSON.stringify({
          serviceId: Number(newAppt.serviceId),
          staffId: Number(newAppt.staffId),
          date: newAppt.date,
          startTime: newAppt.startTime,
          customerName: newAppt.customerName,
          customerEmail: newAppt.customerEmail,
          customerPhone: newAppt.customerPhone,
          internalNotes: newAppt.internalNotes,
          status: 'CONFIRMED',
        }),
      });
      setCreateOpen(false);
      setNewAppt((p) => ({
        ...p,
        customerName: '',
        customerEmail: '',
        customerPhone: '',
        internalNotes: '',
      }));
      setSuccessNotice('New appointment created and confirmed.');
      await loadData();
    } catch (err: any) {
      setCreateError(err.message || 'Could not create appointment');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {successNotice && (
        <div
          role="status"
          className="p-3.5 rounded-[5px] border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-semibold text-emerald-800 dark:text-emerald-200"
        >
          {successNotice}
        </div>
      )}
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-[6px]">
          {(
            [
              { key: 'day', label: 'Daily' },
              { key: 'week', label: 'Weekly' },
              { key: 'month', label: 'Monthly' },
              { key: 'list', label: 'List' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setViewMode(tab.key)}
              className={`btn-3d px-3 py-1.5 text-xs font-semibold rounded-[5px] whitespace-nowrap ${
                viewMode === tab.key
                  ? 'btn-3d-primary'
                  : 'btn-3d-ghost text-slate-700 dark:text-slate-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              aria-label="Search customer appointments"
              className="pl-8 h-9 w-52 text-xs"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer or ref..."
            />
          </div>
          <Select
            aria-label="Filter by appointment status"
            className="h-9 w-36 text-xs"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="ALL">All statuses</option>
            <option value="PENDING">Pending</option>
            <option value="CONFIRMED">Confirmed</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
            <option value="NO_SHOW">No-show</option>
          </Select>
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="w-3.5 h-3.5" />
            Create booking
          </Button>
        </div>
      </div>

      {/* Calendar Date Navigation (Day / Week / Month) */}
      {viewMode !== 'list' && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              aria-label="Previous period"
              onClick={() => shiftFocusDate(viewMode === 'day' ? -1 : viewMode === 'week' ? -7 : -30)}
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <Button size="sm" variant="outline" onClick={() => setFocusDate(getTodayDateString(0))}>
              Today
            </Button>
            <Button
              size="sm"
              variant="outline"
              aria-label="Next period"
              onClick={() => shiftFocusDate(viewMode === 'day' ? 1 : viewMode === 'week' ? 7 : 30)}
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
            <span className="text-sm font-semibold ml-2 font-display">
              {viewMode === 'month' ? focusDate.slice(0, 7) : formatShortDate(focusDate)}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-4 text-xs text-slate-500">
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">Confirmed</span>
            <span className="text-amber-700 dark:text-amber-400 font-medium">Pending</span>
            <span className="text-indigo-700 dark:text-indigo-400 font-medium">Completed</span>
            <span className="text-rose-700 dark:text-rose-400 font-medium">Cancelled</span>
          </div>
        </div>
      )}

      {/* Daily View */}
      {viewMode === 'day' && (
        <Card className="p-5 space-y-3">
          {filtered.filter((a) => a.date === focusDate).length === 0 ? (
            <EmptyState
              title={`No appointments on ${formatShortDate(focusDate)}`}
              description="Use Create booking to schedule a walk-in or switch dates."
            />
          ) : (
            filtered
              .filter((a) => a.date === focusDate)
              .map((appt) => (
                <button
                  key={appt.id}
                  type="button"
                  onClick={() => openManageModal(appt)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors flex flex-wrap items-center justify-between gap-4 ${
                    STATUS_CARD_STYLE[appt.status] || STATUS_CARD_STYLE.CONFIRMED
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <div className="font-mono tabular-nums text-xs font-semibold w-28">
                      {formatTimeDisplay(appt.startTime)} – {formatTimeDisplay(appt.endTime)}
                    </div>
                    <div>
                      <div className="text-sm font-semibold">{appt.customerName}</div>
                      <div className="text-xs opacity-80">
                        {appt.serviceName} · {appt.staffName} · {appt.referenceCode}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 text-xs">
                    <span className="font-mono tabular-nums font-semibold">
                      {formatInr(appt.priceInr)}
                    </span>
                    <StatusLabel status={appt.status} />
                  </div>
                </button>
              ))
          )}
        </Card>
      )}

      {/* Weekly View */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 md:grid-cols-7 gap-3">
          {weekDates.map((day) => {
            const dayAppts = filtered.filter((a) => a.date === day.iso);
            const isToday = day.iso === getTodayDateString(0);
            return (
              <Card
                key={day.iso}
                className={`p-3 min-h-[260px] flex flex-col ${
                  isToday ? 'border-indigo-500 dark:border-indigo-400' : ''
                }`}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-medium text-slate-500">{day.label}</span>
                  <span className="font-mono tabular-nums text-xs font-bold">{day.dayNum}</span>
                </div>
                <div className="space-y-2 flex-1">
                  {dayAppts.length === 0 ? (
                    <div className="text-[11px] text-slate-400 pt-2">Open</div>
                  ) : (
                    dayAppts.map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => openManageModal(appt)}
                        className={`w-full text-left p-2 rounded-lg border text-xs transition-colors ${
                          STATUS_CARD_STYLE[appt.status] || STATUS_CARD_STYLE.CONFIRMED
                        }`}
                      >
                        <div className="font-mono tabular-nums text-[11px] font-semibold">
                          {appt.startTime}
                        </div>
                        <div className="font-semibold truncate mt-0.5">{appt.customerName}</div>
                        <div className="text-[11px] opacity-80 truncate">{appt.serviceName}</div>
                      </button>
                    ))
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Monthly View */}
      {viewMode === 'month' && (
        <Card className="p-4">
          <div className="grid grid-cols-7 gap-2 mb-2 text-center text-xs font-semibold text-slate-500">
            {DAY_SHORT.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-2">
            {monthCells.map((cell, idx) => {
              const cellAppts = cell.iso ? filtered.filter((a) => a.date === cell.iso) : [];
              return (
                <div
                  key={idx}
                  className={`min-h-[86px] p-2 rounded-lg border text-xs ${
                    cell.iso
                      ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40'
                      : 'border-transparent'
                  }`}
                >
                  {cell.dayNum && (
                    <>
                      <div className="font-mono tabular-nums text-[11px] font-semibold text-slate-500 mb-1">
                        {cell.dayNum}
                      </div>
                      <div className="space-y-1">
                        {cellAppts.slice(0, 2).map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => openManageModal(a)}
                            className={`w-full text-left px-1.5 py-0.5 rounded text-[10px] truncate border ${
                              STATUS_CARD_STYLE[a.status] || STATUS_CARD_STYLE.CONFIRMED
                            }`}
                          >
                            {a.startTime} {a.customerName}
                          </button>
                        ))}
                        {cellAppts.length > 2 && (
                          <div className="text-[10px] text-slate-400">
                            +{cellAppts.length - 2} more
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* List View */}
      {viewMode === 'list' && (
        <Card className="overflow-hidden">
          {loading ? (
            <div className="p-8 text-sm text-slate-500">Loading appointments...</div>
          ) : filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No matching appointments"
                description="Try adjusting your status filter or create a new appointment."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Ref</th>
                    <th className="py-3 px-4">Customer</th>
                    <th className="py-3 px-4">Service & Staff</th>
                    <th className="py-3 px-4">Schedule</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filtered.map((appt) => (
                    <tr
                      key={appt.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-500">
                        {appt.referenceCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {appt.customerName}
                        </div>
                        <div className="text-xs text-slate-500">{appt.customerEmail}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-800 dark:text-slate-200">{appt.serviceName}</div>
                        <div className="text-xs text-slate-500">{appt.staffName}</div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-xs">
                        <div>{formatShortDate(appt.date)}</div>
                        <div className="text-slate-500">
                          {formatTimeDisplay(appt.startTime)} – {formatTimeDisplay(appt.endTime)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <div className="font-medium">{formatInr(appt.priceInr)}</div>
                        <div className="text-[11px] text-slate-500">
                          <StatusLabel status={appt.paymentStatus} />
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={appt.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openManageModal(appt)}
                        >
                          Manage
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Manage Appointment Modal */}
      <Modal
        open={Boolean(selectedAppt)}
        onClose={() => setSelectedAppt(null)}
        title={selectedAppt ? `Manage ${selectedAppt.referenceCode}` : 'Manage Appointment'}
        description={
          selectedAppt
            ? `${selectedAppt.customerName} · ${selectedAppt.serviceName} with ${selectedAppt.staffName}`
            : ''
        }
      >
        {selectedAppt && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {selectedAppt.status !== 'CONFIRMED' && (
                <Button
                  size="sm"
                  disabled={actionBusy}
                  onClick={() => updateAppt({ status: 'CONFIRMED' })}
                >
                  Confirm
                </Button>
              )}
              {selectedAppt.status !== 'COMPLETED' && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={actionBusy}
                  onClick={() => updateAppt({ status: 'COMPLETED' })}
                >
                  Mark Completed
                </Button>
              )}
              {selectedAppt.status !== 'NO_SHOW' && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={actionBusy}
                  onClick={() => updateAppt({ status: 'NO_SHOW' })}
                >
                  Mark No-Show
                </Button>
              )}
              {selectedAppt.status !== 'CANCELLED' && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={actionBusy}
                  onClick={() =>
                    updateAppt({ status: 'CANCELLED', cancelReason: 'Cancelled by staff' })
                  }
                >
                  Cancel
                </Button>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <CalendarIcon className="w-3.5 h-3.5" />
                Reschedule & internal notes
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-slate-500">Date</label>
                  <Input
                    type="date"
                    value={rescheduleDate}
                    onChange={(e) => setRescheduleDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] text-slate-500">Start time</label>
                  <Input
                    type="time"
                    value={rescheduleTime}
                    onChange={(e) => setRescheduleTime(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Internal staff notes</label>
                <Textarea
                  rows={3}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Private notes visible only to staff..."
                />
              </div>
              {actionError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {actionError}
                </p>
              )}
              <div className="flex justify-end">
                <Button
                  size="sm"
                  disabled={actionBusy}
                  onClick={() =>
                    updateAppt({
                      date: rescheduleDate,
                      startTime: rescheduleTime,
                      internalNotes: noteDraft,
                    })
                  }
                >
                  Save changes
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Create Walk-In / Manual Booking Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create appointment"
        description="Schedule a manual or walk-in booking with automatic conflict checking."
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Service</label>
              <Select
                value={newAppt.serviceId}
                onChange={(e) => setNewAppt((p) => ({ ...p, serviceId: e.target.value }))}
              >
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({formatInr(s.priceInr)})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Specialist</label>
              <Select
                value={newAppt.staffId}
                onChange={(e) => setNewAppt((p) => ({ ...p, staffId: e.target.value }))}
              >
                {staff.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Date</label>
              <Input
                type="date"
                value={newAppt.date}
                onChange={(e) => setNewAppt((p) => ({ ...p, date: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Start time</label>
              <Input
                type="time"
                value={newAppt.startTime}
                onChange={(e) => setNewAppt((p) => ({ ...p, startTime: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Customer name</label>
              <Input
                required
                value={newAppt.customerName}
                onChange={(e) => setNewAppt((p) => ({ ...p, customerName: e.target.value }))}
                placeholder="Customer full name"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <Input
                value={newAppt.customerPhone}
                onChange={(e) => setNewAppt((p) => ({ ...p, customerPhone: e.target.value }))}
                placeholder="+91 98..."
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Customer email</label>
            <Input
              required
              type="email"
              value={newAppt.customerEmail}
              onChange={(e) => setNewAppt((p) => ({ ...p, customerEmail: e.target.value }))}
              placeholder="client@example.com"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Internal note</label>
            <Input
              value={newAppt.internalNotes}
              onChange={(e) => setNewAppt((p) => ({ ...p, internalNotes: e.target.value }))}
              placeholder="Optional note"
            />
          </div>
          {createError && <p className="text-xs text-rose-600">{createError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={actionBusy}>
              {actionBusy ? 'Saving...' : 'Confirm booking'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
