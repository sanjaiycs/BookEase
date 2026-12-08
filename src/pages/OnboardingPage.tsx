import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Plus, Trash2 } from 'lucide-react';
import { PublicNavbar } from '../components/PublicNavbar';
import { Button, Card, Input, Select, Textarea } from '../components/ui/primitives';
import { useAuth } from '../lib/auth-context';
import { useRouter } from '../lib/router';
import { DAY_NAMES } from '../lib/cn';

export function OnboardingPage() {
  const { user, apiFetch, refreshSession, setActiveBusinessId } = useAuth();
  const { navigate } = useRouter();
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Step 1: Business Info
  const [businessName, setBusinessName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [businessType, setBusinessType] = useState<'Clinic' | 'Salon' | 'Gym' | 'Consultant' | 'Other'>('Salon');
  const [description, setDescription] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState(user?.phone || '+91 ');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('Bengaluru');
  const [logoUrl, setLogoUrl] = useState('');

  // Step 2: Services
  const [services, setServices] = useState([
    {
      name: 'Initial Consultation',
      description: 'Dedicated one-on-one session with tailored recommendations.',
      durationMinutes: 45,
      priceInr: 1200,
      bufferMinutes: 15,
      category: 'Primary',
    },
  ]);

  // Step 3: Working Hours & Holidays
  const [hours, setHours] = useState(() =>
    [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
      dayOfWeek,
      isOpen: dayOfWeek !== 0,
      startTime: '09:00',
      endTime: '18:00',
      breaks: [{ start: '13:00', end: '14:00' }],
    }))
  );
  const [holidays, setHolidays] = useState<Array<{ date: string; reason: string }>>([]);
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayReason, setHolidayReason] = useState('');

  // Step 4: Staff
  const [staffMembers, setStaffMembers] = useState([
    {
      name: user?.name || 'Lead Specialist',
      email: user?.email || 'specialist@business.in',
      roleTitle: 'Founder & Specialist',
      serviceIndices: [0],
    },
  ]);

  // Step 5: Booking Settings & Plan
  const [minAdvanceMinutes, setMinAdvanceMinutes] = useState(60);
  const [maxAdvanceDays, setMaxAdvanceDays] = useState(60);
  const [cancellationPolicy, setCancellationPolicy] = useState(
    'Free cancellation up to 12 hours before your scheduled appointment.'
  );
  const [reschedulingPolicy, setReschedulingPolicy] = useState(
    'Appointments may be rescheduled up to 6 hours before start time.'
  );
  const [paymentRequirement, setPaymentRequirement] = useState<'OPTIONAL' | 'FULL' | 'ADVANCE' | 'PAY_LATER'>('OPTIONAL');
  const [advancePaymentPercent, setAdvancePaymentPercent] = useState(25);
  const [planSlug, setPlanSlug] = useState<'starter' | 'professional' | 'business'>('professional');

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16]">
        <PublicNavbar />
        <div className="max-w-md mx-auto px-6 py-20 text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Sign in to register your business
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Create a BookEase account first so your business workspace and booking page are linked to you.
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Button onClick={() => navigate('/register')}>Create account</Button>
            <Button variant="outline" onClick={() => navigate('/login')}>Sign in</Button>
          </div>
        </div>
      </div>
    );
  }

  const autoSlug = (val: string) =>
    val
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);

  const validateStep = () => {
    setError('');
    if (step === 1) {
      if (businessName.trim().length < 2) return setError('Business name is required.');
      if (!email.includes('@')) return setError('Valid business email is required.');
      if (phone.trim().length < 6) return setError('Phone number is required.');
      if (address.trim().length < 3) return setError('Business address is required.');
    }
    if (step === 2) {
      if (services.length === 0 || services.some((s) => s.name.trim().length < 2)) {
        return setError('Add at least one service with a valid name.');
      }
    }
    if (step === 4) {
      if (staffMembers.length === 0 || staffMembers.some((m) => m.name.trim().length < 2 || !m.email.includes('@'))) {
        return setError('Add at least one staff member with a valid name and email.');
      }
    }
    setStep((prev) => Math.min(5, prev + 1));
  };

  const handleComplete = async () => {
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch('/api/business/onboarding', {
        method: 'POST',
        body: JSON.stringify({
          businessName,
          slug: slug || autoSlug(businessName),
          businessType,
          description,
          email,
          phone,
          address,
          city,
          logoUrl,
          timezone: 'Asia/Kolkata',
          planSlug,
          services,
          workingHours: hours,
          holidays,
          staff: staffMembers,
          settings: {
            minAdvanceMinutes,
            maxAdvanceDays,
            cancellationPolicy,
            reschedulingPolicy,
            paymentRequirement,
            advancePaymentPercent,
          },
        }),
      });
      await refreshSession();
      if (res.business?.id) {
        setActiveBusinessId(res.business.id);
      }
      navigate('/dashboard');
    } catch (err: any) {
      setError(err?.message || 'Failed to launch business workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  const stepsMeta = [
    'Business Info',
    'Services',
    'Working Hours',
    'Staff Roster',
    'Booking Rules',
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F9] dark:bg-[#060A13] text-slate-950 dark:text-slate-50">
      <PublicNavbar />

      <main className="flex-1 max-w-3xl w-full mx-auto px-6 py-10 space-y-8">
        <div>
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            Step {step} of 5 · {stepsMeta[step - 1]}
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1">
            Launch your BookEase booking page
          </h1>
          <div className="mt-5 grid grid-cols-5 gap-2">
            {stepsMeta.map((label, idx) => (
              <div key={label} className="space-y-1.5">
                <div
                  className={`h-1.5 rounded-full transition-colors ${
                    idx + 1 <= step ? 'bg-indigo-600 dark:bg-indigo-400' : 'bg-slate-200 dark:bg-slate-800'
                  }`}
                />
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate hidden sm:block">
                  {label}
                </div>
              </div>
            ))}
          </div>
        </div>

        <Card className="p-6 sm:p-8 space-y-6">
          {step === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ob-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Business name
                  </label>
                  <Input
                    id="ob-name"
                    value={businessName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setBusinessName(val);
                      if (!slugTouched) setSlug(autoSlug(val));
                    }}
                    placeholder="Lumina Wellness Salon"
                  />
                </div>
                <div>
                  <label htmlFor="ob-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Business category
                  </label>
                  <Select
                    id="ob-type"
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value as any)}
                  >
                    <option value="Salon">Salon</option>
                    <option value="Clinic">Clinic</option>
                    <option value="Gym">Gym / Fitness Studio</option>
                    <option value="Consultant">Consultant / Advisory</option>
                    <option value="Other">Other</option>
                  </Select>
                </div>
              </div>

              <div>
                <label htmlFor="ob-slug" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Public booking URL
                </label>
                <div className="flex items-center">
                  <span className="h-10 px-3 inline-flex items-center text-xs font-mono bg-slate-200/80 dark:bg-slate-800 border border-r-0 border-slate-300 dark:border-slate-600 rounded-l-[5px] text-slate-700 dark:text-slate-300">
                    bookease.com/book/
                  </span>
                  <Input
                    id="ob-slug"
                    className="rounded-l-none font-mono"
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(autoSlug(e.target.value));
                    }}
                    placeholder="lumina-salon"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ob-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Business description
                </label>
                <Textarea
                  id="ob-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe your specialty, atmosphere, and what clients can expect..."
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ob-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Business email
                  </label>
                  <Input
                    id="ob-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="hello@business.in"
                  />
                </div>
                <div>
                  <label htmlFor="ob-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Phone number
                  </label>
                  <Input
                    id="ob-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="ob-addr" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Street address
                  </label>
                  <Input
                    id="ob-addr"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="12th Main Road, Indiranagar"
                  />
                </div>
                <div>
                  <label htmlFor="ob-city" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    City
                  </label>
                  <Input
                    id="ob-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="ob-logo" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Business logo URL (optional)
                </label>
                <Input
                  id="ob-logo"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://..."
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Add the services clients can book online. You can add more anytime.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setServices((prev) => [
                      ...prev,
                      {
                        name: '',
                        description: '',
                        durationMinutes: 30,
                        priceInr: 1000,
                        bufferMinutes: 10,
                        category: 'General',
                      },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add service
                </Button>
              </div>

              {services.map((svc, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-500">Service {idx + 1}</span>
                    {services.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove service ${idx + 1}`}
                        onClick={() => setServices((p) => p.filter((_, i) => i !== idx))}
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      value={svc.name}
                      onChange={(e) =>
                        setServices((p) =>
                          p.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      placeholder="Service name"
                    />
                    <Input
                      value={svc.category}
                      onChange={(e) =>
                        setServices((p) =>
                          p.map((item, i) =>
                            i === idx ? { ...item, category: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Category"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="text-[11px] text-slate-500">Duration (min)</label>
                      <Input
                        type="number"
                        value={svc.durationMinutes}
                        onChange={(e) =>
                          setServices((p) =>
                            p.map((item, i) =>
                              i === idx ? { ...item, durationMinutes: Number(e.target.value) } : item
                            )
                          )
                        }
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500">Buffer (min)</label>
                      <Input
                        type="number"
                        value={svc.bufferMinutes}
                        onChange={(e) =>
                          setServices((p) =>
                            p.map((item, i) =>
                              i === idx ? { ...item, bufferMinutes: Number(e.target.value) } : item
                            )
                          )
                        }
                      />
                    </div>
                    <div>
                      <label className="text-[11px] text-slate-500">Price (INR)</label>
                      <Input
                        type="number"
                        value={svc.priceInr}
                        onChange={(e) =>
                          setServices((p) =>
                            p.map((item, i) =>
                              i === idx ? { ...item, priceInr: Number(e.target.value) } : item
                            )
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {step === 3 && (
            <div className="space-y-6">
              <div className="space-y-2.5">
                {hours.map((h, idx) => (
                  <div
                    key={h.dayOfWeek}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 border-b border-slate-100 dark:border-slate-800 last:border-none"
                  >
                    <label className="flex items-center gap-2.5 w-32 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={h.isOpen}
                        onChange={(e) =>
                          setHours((p) =>
                            p.map((d, i) => (i === idx ? { ...d, isOpen: e.target.checked } : d))
                          )
                        }
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>{DAY_NAMES[h.dayOfWeek]}</span>
                    </label>
                    {h.isOpen ? (
                      <div className="flex items-center gap-2 text-xs font-mono">
                        <input
                          type="time"
                          value={h.startTime}
                          onChange={(e) =>
                            setHours((p) =>
                              p.map((d, i) => (i === idx ? { ...d, startTime: e.target.value } : d))
                            )
                          }
                          className="h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                        <span>to</span>
                        <input
                          type="time"
                          value={h.endTime}
                          onChange={(e) =>
                            setHours((p) =>
                              p.map((d, i) => (i === idx ? { ...d, endTime: e.target.value } : d))
                            )
                          }
                          className="h-9 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                        />
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">Closed</span>
                    )}
                  </div>
                ))}
              </div>

              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Holidays & closed dates (optional)
                </h3>
                <div className="flex flex-wrap gap-2">
                  <Input
                    type="date"
                    className="w-44"
                    value={holidayDate}
                    onChange={(e) => setHolidayDate(e.target.value)}
                  />
                  <Input
                    className="flex-1 min-w-[180px]"
                    value={holidayReason}
                    onChange={(e) => setHolidayReason(e.target.value)}
                    placeholder="Reason (e.g. Republic Day)"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      if (!holidayDate) return;
                      setHolidays((p) => [...p, { date: holidayDate, reason: holidayReason || 'Holiday' }]);
                      setHolidayDate('');
                      setHolidayReason('');
                    }}
                  >
                    Add holiday
                  </Button>
                </div>
                {holidays.length > 0 && (
                  <ul className="space-y-1 text-xs">
                    {holidays.map((hol, idx) => (
                      <li key={idx} className="flex items-center justify-between py-1">
                        <span className="font-mono">{hol.date} · {hol.reason}</span>
                        <button
                          type="button"
                          onClick={() => setHolidays((p) => p.filter((_, i) => i !== idx))}
                          className="text-rose-600 hover:underline"
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-5">
              <div className="flex items-center justify-between">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Add team members who will fulfill bookings.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setStaffMembers((p) => [
                      ...p,
                      {
                        name: '',
                        email: '',
                        roleTitle: 'Specialist',
                        serviceIndices: services.map((_, i) => i),
                      },
                    ])
                  }
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add staff
                </Button>
              </div>

              {staffMembers.map((m, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <Input
                      value={m.name}
                      onChange={(e) =>
                        setStaffMembers((p) =>
                          p.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item))
                        )
                      }
                      placeholder="Full name"
                    />
                    <Input
                      type="email"
                      value={m.email}
                      onChange={(e) =>
                        setStaffMembers((p) =>
                          p.map((item, i) => (i === idx ? { ...item, email: e.target.value } : item))
                        )
                      }
                      placeholder="Email"
                    />
                    <Input
                      value={m.roleTitle}
                      onChange={(e) =>
                        setStaffMembers((p) =>
                          p.map((item, i) =>
                            i === idx ? { ...item, roleTitle: e.target.value } : item
                          )
                        )
                      }
                      placeholder="Title"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ob-min" className="block text-xs font-medium mb-1.5">
                    Minimum advance notice (minutes)
                  </label>
                  <Input
                    id="ob-min"
                    type="number"
                    value={minAdvanceMinutes}
                    onChange={(e) => setMinAdvanceMinutes(Number(e.target.value))}
                  />
                </div>
                <div>
                  <label htmlFor="ob-max" className="block text-xs font-medium mb-1.5">
                    Max advance booking window (days)
                  </label>
                  <Input
                    id="ob-max"
                    type="number"
                    value={maxAdvanceDays}
                    onChange={(e) => setMaxAdvanceDays(Number(e.target.value))}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="ob-payreq" className="block text-xs font-medium mb-1.5">
                    Payment requirement
                  </label>
                  <Select
                    id="ob-payreq"
                    value={paymentRequirement}
                    onChange={(e) => setPaymentRequirement(e.target.value as any)}
                  >
                    <option value="OPTIONAL">Optional online or pay at venue</option>
                    <option value="FULL">Require full payment online</option>
                    <option value="ADVANCE">Require advance deposit online</option>
                    <option value="PAY_LATER">Pay at venue only</option>
                  </Select>
                </div>
                <div>
                  <label htmlFor="ob-plan" className="block text-xs font-medium mb-1.5">
                    Subscription plan (14-day free trial)
                  </label>
                  <Select
                    id="ob-plan"
                    value={planSlug}
                    onChange={(e) => setPlanSlug(e.target.value as any)}
                  >
                    <option value="starter">Starter — ₹999/mo</option>
                    <option value="professional">Professional — ₹2,999/mo</option>
                    <option value="business">Business — ₹6,999/mo</option>
                  </Select>
                </div>
              </div>

              {paymentRequirement === 'ADVANCE' && (
                <div>
                  <label htmlFor="ob-adv" className="block text-xs font-medium mb-1.5">
                    Advance deposit percentage (%)
                  </label>
                  <Input
                    id="ob-adv"
                    type="number"
                    min={10}
                    max={90}
                    value={advancePaymentPercent}
                    onChange={(e) => setAdvancePaymentPercent(Number(e.target.value))}
                  />
                </div>
              )}

              <div>
                <label htmlFor="ob-cancel" className="block text-xs font-medium mb-1.5">
                  Cancellation policy
                </label>
                <Input
                  id="ob-cancel"
                  value={cancellationPolicy}
                  onChange={(e) => setCancellationPolicy(e.target.value)}
                />
              </div>

              <div>
                <label htmlFor="ob-resched" className="block text-xs font-medium mb-1.5">
                  Rescheduling policy
                </label>
                <Input
                  id="ob-resched"
                  value={reschedulingPolicy}
                  onChange={(e) => setReschedulingPolicy(e.target.value)}
                />
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
              {error}
            </p>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <Button
              variant="outline"
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
            >
              <ArrowLeft className="w-4 h-4" />
              Previous
            </Button>

            {step < 5 ? (
              <Button onClick={validateStep}>
                Next step
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button onClick={handleComplete} disabled={submitting}>
                <Check className="w-4 h-4" />
                {submitting ? 'Provisioning workspace...' : 'Launch booking page'}
              </Button>
            )}
          </div>
        </Card>
      </main>
    </div>
  );
}
