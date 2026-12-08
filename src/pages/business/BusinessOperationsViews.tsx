import React, { useEffect, useState } from 'react';
import { Edit2, Plus, Search, Trash2 } from 'lucide-react';
import {
  Button,
  Card,
  EmptyState,
  Input,
  MediaImage,
  Modal,
  Select,
  StatusLabel,
  Textarea,
} from '../../components/ui/primitives';
import { useAuth } from '../../lib/auth-context';
import { DAY_NAMES, formatInr, formatShortDate } from '../../lib/cn';

// --- 1. Services Management ---
export function BusinessServicesView() {
  const { apiFetch } = useAuth();
  const [services, setServices] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: '',
    description: '',
    category: 'General',
    durationMinutes: 45,
    bufferMinutes: 15,
    priceInr: 1200,
    isActive: true,
    staffIds: [] as number[],
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [sRes, stRes] = await Promise.all([
      apiFetch('/api/business/services'),
      apiFetch('/api/business/staff'),
    ]);
    setServices(sRes.services || []);
    setStaff(stRes.staff || []);
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      name: '',
      description: '',
      category: 'General',
      durationMinutes: 45,
      bufferMinutes: 15,
      priceInr: 1200,
      isActive: true,
      staffIds: staff.map((m) => m.id),
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (svc: any) => {
    setEditingId(svc.id);
    setForm({
      name: svc.name,
      description: svc.description || '',
      category: svc.category || 'General',
      durationMinutes: svc.durationMinutes,
      bufferMinutes: svc.bufferMinutes,
      priceInr: svc.priceInr,
      isActive: svc.isActive,
      staffIds: svc.staffIds || [],
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (editingId) {
        await apiFetch(`/api/business/services/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/business/services', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err.message || 'Could not save service');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    await apiFetch(`/api/business/services/${id}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold">Services catalog</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Configure service durations, pricing, buffer intervals, and assigned staff.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="w-3.5 h-3.5" />
          Add service
        </Button>
      </div>

      {services.length === 0 ? (
        <EmptyState
          title="No services created yet"
          description="Add your first bookable service so customers can schedule appointments."
          action={<Button onClick={openCreate}>Add first service</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {services.map((svc) => (
            <Card key={svc.id} className="p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {svc.category} · <StatusLabel status={svc.isActive ? 'ACTIVE' : 'DEACTIVATED'} />
                  </div>
                  <div className="font-mono tabular-nums text-sm font-bold">
                    {formatInr(svc.priceInr)}
                  </div>
                </div>
                <h3 className="font-display text-base font-semibold mt-1.5">{svc.name}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 line-clamp-2">
                  {svc.description}
                </p>
                <div className="mt-3 text-xs font-mono tabular-nums text-slate-500">
                  {svc.durationMinutes} min duration · {svc.bufferMinutes} min buffer
                </div>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  {svc.staffIds?.length || 0} staff assigned
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label={`Edit ${svc.name}`}
                    onClick={() => openEdit(svc)}
                    className="btn-3d btn-3d-outline p-1.5 rounded-[5px]"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${svc.name}`}
                    onClick={() => handleDelete(svc.id)}
                    className="btn-3d btn-3d-outline p-1.5 rounded-[5px] hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit service' : 'Add new service'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="svc-name" className="block text-xs font-medium mb-1">
                Service name
              </label>
              <Input
                id="svc-name"
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Deep Tissue Massage"
              />
            </div>
            <div>
              <label htmlFor="svc-cat" className="block text-xs font-medium mb-1">
                Category
              </label>
              <Input
                id="svc-cat"
                value={form.category}
                onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label htmlFor="svc-desc" className="block text-xs font-medium mb-1">
              Description
            </label>
            <Textarea
              id="svc-desc"
              rows={2}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="svc-dur" className="block text-xs font-medium mb-1">
                Duration (min)
              </label>
              <Input
                id="svc-dur"
                type="number"
                value={form.durationMinutes}
                onChange={(e) => setForm((p) => ({ ...p, durationMinutes: Number(e.target.value) }))}
              />
            </div>
            <div>
              <label htmlFor="svc-buf" className="block text-xs font-medium mb-1">
                Buffer (min)
              </label>
              <Input
                id="svc-buf"
                type="number"
                value={form.bufferMinutes}
                onChange={(e) => setForm((p) => ({ ...p, bufferMinutes: Number(e.target.value) }))}
              />
            </div>
            <div>
              <label htmlFor="svc-price" className="block text-xs font-medium mb-1">
                Price (INR)
              </label>
              <Input
                id="svc-price"
                type="number"
                value={form.priceInr}
                onChange={(e) => setForm((p) => ({ ...p, priceInr: Number(e.target.value) }))}
              />
            </div>
          </div>

          {staff.length > 0 && (
            <div>
              <div className="text-xs font-medium mb-1.5">Assigned specialists</div>
              <div className="flex flex-wrap gap-2">
                {staff.map((m) => {
                  const checked = form.staffIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setForm((p) => ({
                            ...p,
                            staffIds: e.target.checked
                              ? [...p.staffIds, m.id]
                              : p.staffIds.filter((id) => id !== m.id),
                          }))
                        }
                      />
                      <span>{m.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {error && <p className="text-xs text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving...' : 'Save service'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// --- 2. Staff Management ---
export function BusinessStaffView() {
  const { apiFetch } = useAuth();
  const [staff, setStaff] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    roleTitle: 'Specialist',
    bio: '',
    isActive: true,
    serviceIds: [] as number[],
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [stRes, sRes] = await Promise.all([
      apiFetch('/api/business/staff'),
      apiFetch('/api/business/services'),
    ]);
    setStaff(stRes.staff || []);
    setServices(sRes.services || []);
  };

  useEffect(() => {
    load();
  }, []);

  const openCreate = () => {
    setEditingId(null);
    setForm({
      name: '',
      email: '',
      phone: '',
      roleTitle: 'Specialist',
      bio: '',
      isActive: true,
      serviceIds: services.map((s) => s.id),
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (m: any) => {
    setEditingId(m.id);
    setForm({
      name: m.name,
      email: m.email,
      phone: m.phone || '',
      roleTitle: m.roleTitle || 'Specialist',
      bio: m.bio || '',
      isActive: m.isActive,
      serviceIds: m.serviceIds || [],
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (editingId) {
        await apiFetch(`/api/business/staff/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
      } else {
        await apiFetch('/api/business/staff', {
          method: 'POST',
          body: JSON.stringify(form),
        });
      }
      setModalOpen(false);
      await load();
    } catch (err: any) {
      setError(err.message || 'Failed to save staff');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold">Team & specialists</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Manage staff profiles, assigned services, and individual booking performance.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="w-3.5 h-3.5" />
          Add staff
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {staff.map((m) => (
          <Card key={m.id} className="p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center gap-3">
                <MediaImage
                  src={m.avatarUrl}
                  alt={m.name}
                  fallbackTitle={m.name}
                  className="w-11 h-11 rounded-full shrink-0 text-xs"
                />
                <div className="min-w-0">
                  <div className="font-semibold text-sm truncate">{m.name}</div>
                  <div className="text-xs text-slate-500 truncate">{m.roleTitle}</div>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-3 line-clamp-2">
                {m.bio || m.email}
              </p>
              <div className="mt-4 grid grid-cols-3 gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-center">
                <div>
                  <div className="font-mono tabular-nums text-sm font-bold">
                    {m.stats?.totalBookings || 0}
                  </div>
                  <div className="text-[11px] text-slate-500">Bookings</div>
                </div>
                <div>
                  <div className="font-mono tabular-nums text-sm font-bold">
                    {m.serviceIds?.length || 0}
                  </div>
                  <div className="text-[11px] text-slate-500">Services</div>
                </div>
                <div>
                  <div className="font-mono tabular-nums text-sm font-bold">
                    {formatInr(m.stats?.revenueInr || 0)}
                  </div>
                  <div className="text-[11px] text-slate-500">Revenue</div>
                </div>
              </div>
            </div>
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <StatusLabel status={m.isActive ? 'ACTIVE' : 'DEACTIVATED'} />
              <Button size="sm" variant="outline" onClick={() => openEdit(m)}>
                Edit profile
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit staff member' : 'Add staff member'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Full name</label>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Role title</label>
              <Input
                value={form.roleTitle}
                onChange={(e) => setForm((p) => ({ ...p, roleTitle: e.target.value }))}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Email</label>
              <Input
                required
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <Input
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Short bio</label>
            <Textarea
              rows={2}
              value={form.bio}
              onChange={(e) => setForm((p) => ({ ...p, bio: e.target.value }))}
            />
          </div>
          <div>
            <div className="text-xs font-medium mb-1.5">Assigned services</div>
            <div className="flex flex-wrap gap-2">
              {services.map((s) => (
                <label
                  key={s.id}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={form.serviceIds.includes(s.id)}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        serviceIds: e.target.checked
                          ? [...p.serviceIds, s.id]
                          : p.serviceIds.filter((id) => id !== s.id),
                      }))
                    }
                  />
                  <span>{s.name}</span>
                </label>
              ))}
            </div>
          </div>
          {error && <p className="text-xs text-rose-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving...' : 'Save staff'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// --- 3. Availability & Holidays ---
export function BusinessAvailabilityView() {
  const { apiFetch } = useAuth();
  const [selectedScope, setSelectedScope] = useState<string>('business'); // 'business' or staffId
  const [staff, setStaff] = useState<any[]>([]);
  const [businessHours, setBusinessHours] = useState<any[]>([]);
  const [staffHours, setStaffHours] = useState<any[]>([]);
  const [exceptions, setExceptions] = useState<any[]>([]);
  const [editableHours, setEditableHours] = useState<any[]>([]);
  const [savedMsg, setSavedMsg] = useState('');

  // New holiday / leave exception
  const [exDate, setExDate] = useState('');
  const [exReason, setExReason] = useState('');
  const [exStaffId, setExStaffId] = useState<string>('business');

  const defaultWeek = () =>
    [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      isOpen: dayOfWeek !== 0,
      startTime: '09:00',
      endTime: '18:00',
      breaks: [{ start: '13:00', end: '14:00' }],
    }));

  const load = async () => {
    const res = await apiFetch('/api/business/availability');
    setStaff(res.staff || []);
    setBusinessHours(res.businessHours || []);
    setStaffHours(res.staffHours || []);
    setExceptions(res.exceptions || []);
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    if (selectedScope === 'business') {
      setEditableHours(businessHours.length === 7 ? businessHours : defaultWeek());
    } else {
      const sid = Number(selectedScope);
      const existing = staffHours.filter((h) => h.staffId === sid);
      setEditableHours(existing.length === 7 ? existing : businessHours.length === 7 ? businessHours : defaultWeek());
    }
  }, [selectedScope, businessHours, staffHours]);

  const handleSaveHours = async () => {
    setSavedMsg('');
    await apiFetch('/api/business/availability/hours', {
      method: 'PUT',
      body: JSON.stringify({
        staffId: selectedScope === 'business' ? null : Number(selectedScope),
        hours: editableHours.map((h) => ({
          dayOfWeek: h.dayOfWeek,
          isOpen: h.isOpen,
          startTime: h.startTime,
          endTime: h.endTime,
          breaks: h.breaks || [],
        })),
      }),
    });
    await load();
    setSavedMsg('Weekly schedule saved.');
  };

  const handleAddException = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exDate || !exReason.trim()) return;
    await apiFetch('/api/business/availability/exceptions', {
      method: 'POST',
      body: JSON.stringify({
        staffId: exStaffId === 'business' ? null : Number(exStaffId),
        date: exDate,
        isClosed: true,
        reason: exReason.trim(),
      }),
    });
    setExDate('');
    setExReason('');
    await load();
  };

  const handleDeleteException = async (id: number) => {
    await apiFetch(`/api/business/availability/exceptions/${id}`, { method: 'DELETE' });
    await load();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <Card className="lg:col-span-7 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold">Weekly working hours & breaks</h2>
            <p className="text-xs text-slate-500">
              Configure business-wide hours or override schedules per specialist.
            </p>
          </div>
          <Select
            aria-label="Choose schedule scope"
            className="w-52 h-9 text-xs"
            value={selectedScope}
            onChange={(e) => setSelectedScope(e.target.value)}
          >
            <option value="business">Business Default Schedule</option>
            {staff.map((m) => (
              <option key={m.id} value={String(m.id)}>
                Staff: {m.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {editableHours.map((day, idx) => (
            <div key={day.dayOfWeek} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 w-32 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={day.isOpen}
                  onChange={(e) =>
                    setEditableHours((p) =>
                      p.map((d, i) => (i === idx ? { ...d, isOpen: e.target.checked } : d))
                    )
                  }
                />
                <span>{DAY_NAMES[day.dayOfWeek]}</span>
              </label>

              {day.isOpen ? (
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <input
                    type="time"
                    value={day.startTime}
                    onChange={(e) =>
                      setEditableHours((p) =>
                        p.map((d, i) => (i === idx ? { ...d, startTime: e.target.value } : d))
                      )
                    }
                    className="h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <span>–</span>
                  <input
                    type="time"
                    value={day.endTime}
                    onChange={(e) =>
                      setEditableHours((p) =>
                        p.map((d, i) => (i === idx ? { ...d, endTime: e.target.value } : d))
                      )
                    }
                    className="h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <span className="text-slate-400 ml-2">Break:</span>
                  <input
                    type="time"
                    value={day.breaks?.[0]?.start || '13:00'}
                    onChange={(e) =>
                      setEditableHours((p) =>
                        p.map((d, i) =>
                          i === idx
                            ? {
                                ...d,
                                breaks: [{ start: e.target.value, end: d.breaks?.[0]?.end || '14:00' }],
                              }
                            : d
                        )
                      )
                    }
                    className="h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                  <span>–</span>
                  <input
                    type="time"
                    value={day.breaks?.[0]?.end || '14:00'}
                    onChange={(e) =>
                      setEditableHours((p) =>
                        p.map((d, i) =>
                          i === idx
                            ? {
                                ...d,
                                breaks: [{ start: d.breaks?.[0]?.start || '13:00', end: e.target.value }],
                              }
                            : d
                        )
                      )
                    }
                    className="h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                  />
                </div>
              ) : (
                <span className="text-xs text-slate-400">Closed</span>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-emerald-600 dark:text-emerald-400">{savedMsg}</span>
          <Button size="sm" onClick={handleSaveHours}>
            Save schedule
          </Button>
        </div>
      </Card>

      <Card className="lg:col-span-5 p-6 space-y-5">
        <div>
          <h2 className="font-display text-base font-semibold">Holidays & staff leave days</h2>
          <p className="text-xs text-slate-500">
            Block specific dates for studio closures or individual staff leave.
          </p>
        </div>

        <form onSubmit={handleAddException} className="space-y-3">
          <Select value={exStaffId} onChange={(e) => setExStaffId(e.target.value)}>
            <option value="business">Entire Business (Holiday)</option>
            {staff.map((m) => (
              <option key={m.id} value={String(m.id)}>
                Leave: {m.name}
              </option>
            ))}
          </Select>
          <Input type="date" required value={exDate} onChange={(e) => setExDate(e.target.value)} />
          <Input
            required
            value={exReason}
            onChange={(e) => setExReason(e.target.value)}
            placeholder="Reason (e.g. Diwali Closure, Annual Leave)"
          />
          <Button type="submit" size="sm" variant="outline" className="w-full">
            Add unavailable date
          </Button>
        </form>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-2">
          {exceptions.length === 0 ? (
            <p className="text-xs text-slate-500">No upcoming holidays or leave dates.</p>
          ) : (
            exceptions.map((ex) => {
              const memberName = ex.staffId
                ? staff.find((s) => s.id === ex.staffId)?.name || 'Staff'
                : 'Business Holiday';
              return (
                <div key={ex.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-mono font-semibold">{formatShortDate(ex.date)}</div>
                    <div className="text-slate-500">
                      {ex.reason} · {memberName}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Remove exception ${ex.reason}`}
                    onClick={() => handleDeleteException(ex.id)}
                    className="btn-3d btn-3d-outline p-1.5 rounded-[5px] hover:text-rose-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}

// --- 4. Customer CRM ---
export function BusinessCustomersView() {
  const { apiFetch } = useAuth();
  const [customers, setCustomers] = useState<any[]>([]);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const load = async (q = '') => {
    const res = await apiFetch(`/api/business/customers?search=${encodeURIComponent(q)}`);
    setCustomers(res.customers || []);
  };

  useEffect(() => {
    load(search);
  }, [search]);

  const handleSaveNotes = async () => {
    if (!selected) return;
    await apiFetch(`/api/business/customers/${selected.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ notes: noteDraft }),
    });
    await load(search);
    setSelected((p: any) => (p ? { ...p, notes: noteDraft } : null));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold">Customer directory</h2>
          <p className="text-xs text-slate-500">
            Track client lifetime spend, booking history, and private service preferences.
          </p>
        </div>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            aria-label="Search customers"
            className="pl-8 h-9 w-64 text-xs"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or phone..."
          />
        </div>
      </div>

      <Card className="overflow-hidden">
        {customers.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No customers found"
              description="Customers are automatically added when they book an appointment."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500">
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4 text-right">Bookings</th>
                  <th className="py-3 px-4 text-right">Total Spent</th>
                  <th className="py-3 px-4 text-right">Upcoming</th>
                  <th className="py-3 px-4 text-right">Profile</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-medium">{c.name}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      <div>{c.email}</div>
                      <div>{c.phone}</div>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {c.bookingsCount}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">
                      {formatInr(c.totalSpentInr)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {c.upcomingCount}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setSelected(c);
                          setNoteDraft(c.notes || '');
                        }}
                      >
                        View
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || 'Customer Profile'}
        description={selected ? `${selected.email} · ${selected.phone || ''}` : ''}
        maxWidth="max-w-xl"
      >
        {selected && (
          <div className="space-y-5">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                <div className="font-mono tabular-nums text-base font-bold">
                  {formatInr(selected.totalSpentInr)}
                </div>
                <div className="text-[11px] text-slate-500">Lifetime spend</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                <div className="font-mono tabular-nums text-base font-bold">
                  {selected.bookingsCount}
                </div>
                <div className="text-[11px] text-slate-500">Total bookings</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900">
                <div className="font-mono tabular-nums text-base font-bold">
                  {selected.upcomingCount}
                </div>
                <div className="text-[11px] text-slate-500">Upcoming</div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Internal CRM notes</label>
              <Textarea
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="Preferences, allergies, notes..."
              />
              <div className="mt-2 flex justify-end">
                <Button size="sm" onClick={handleSaveNotes}>
                  Save notes
                </Button>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold mb-2">Booking history</div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                {(selected.appointments || []).map((a: any) => (
                  <div key={a.id} className="py-2 flex items-center justify-between text-xs">
                    <div>
                      <div className="font-medium">{a.serviceName}</div>
                      <div className="text-slate-500 font-mono">
                        {a.date} {a.startTime} · {a.staffName}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono font-semibold">{formatInr(a.priceInr)}</div>
                      <StatusLabel status={a.status} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
