import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Star,
  User,
} from 'lucide-react';
import { PublicFooter, PublicNavbar } from '../components/PublicNavbar';
import {
  Button,
  Card,
  Input,
  MediaImage,
  Modal,
  StatusLabel,
  Textarea,
} from '../components/ui/primitives';
import { Link, useRouter } from '../lib/router';
import { useAuth } from '../lib/auth-context';
import {
  DAY_SHORT,
  formatFullDate,
  formatInr,
  formatShortDate,
  getTodayDateString,
} from '../lib/cn';
import { formatTimeDisplay } from '../lib/scheduling';

interface ServiceItem {
  id: number;
  name: string;
  description: string;
  category: string;
  durationMinutes: number;
  bufferMinutes: number;
  priceInr: number;
  staffIds: number[];
}

interface StaffItem {
  id: number;
  name: string;
  roleTitle: string;
  bio: string;
  avatarUrl: string;
  serviceIds: number[];
}

interface SlotItem {
  startTime: string;
  endTime: string;
  startAtUtc: string;
  endAtUtc: string;
  availableStaffIds: number[];
  assignedStaffId: number;
}

export function PublicBookingPage({ slug }: { slug: string }) {
  const { navigate, search } = useRouter();
  const { user, apiFetch } = useAuth();
  const initialParams = useMemo(() => new URLSearchParams(search), [search]);
  const initialServiceIdParam = Number(initialParams.get('serviceId') || 0);
  const initialDateParam = initialParams.get('date') || '';
  const initialTimeParam = initialParams.get('time') || '';

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Booking wizard state
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [selectedStaffId, setSelectedStaffId] = useState<number | null>(null); // null = Any available
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    /^\d{4}-\d{2}-\d{2}$/.test(initialDateParam) ? initialDateParam : getTodayDateString(1)
  );
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);

  // Customer details
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerNotes, setCustomerNotes] = useState('');
  const [paymentOption, setPaymentOption] = useState<'FULL' | 'ADVANCE' | 'PAY_LATER'>('PAY_LATER');
  const [step, setStep] = useState<'select' | 'details' | 'review'>('select');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Razorpay Sandbox / Checkout Modal
  const [pendingPaymentOrder, setPendingPaymentOrder] = useState<any>(null);
  const [pendingBookingRef, setPendingBookingRef] = useState<string>('');
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState('');

  // Review form
  const [reviewName, setReviewName] = useState('');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewStatus, setReviewStatus] = useState('');
  const [copiedUrl, setCopiedUrl] = useState(false);

  const handleCopyBookingLink = () => {
    const shareUrl = `${window.location.origin}/book/${slug}`;
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  useEffect(() => {
    if (user) {
      setCustomerName((prev) => prev || user.name || '');
      setCustomerEmail((prev) => prev || user.email || '');
      setCustomerPhone((prev) => prev || user.phone || '');
    }
  }, [user]);

  useEffect(() => {
    setLoading(true);
    setError('');
    fetch(`/api/public/businesses/${encodeURIComponent(slug)}`)
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || 'Business not found');
        return j;
      })
      .then((res) => {
        setData(res);
        if (res.services?.length > 0) {
          const matchedSvc = initialServiceIdParam
            ? res.services.find((s: ServiceItem) => s.id === initialServiceIdParam)
            : null;
          setSelectedService(matchedSvc || res.services[0]);
        }
        const reqMode = res.settings?.paymentRequirement || 'OPTIONAL';
        if (reqMode === 'FULL') setPaymentOption('FULL');
        else if (reqMode === 'ADVANCE') setPaymentOption('ADVANCE');
        else if (reqMode === 'OPTIONAL') setPaymentOption('FULL');
        else setPaymentOption('PAY_LATER');
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [slug, initialServiceIdParam]);

  // Fetch genuinely available slots whenever service, staff, or date changes
  useEffect(() => {
    if (!selectedService || !selectedDate) return;
    setSlotsLoading(true);
    setSelectedSlot(null);
    const params = new URLSearchParams({
      serviceId: String(selectedService.id),
      date: selectedDate,
    });
    if (selectedStaffId) {
      params.set('staffId', String(selectedStaffId));
    }
    fetch(`/api/public/businesses/${encodeURIComponent(slug)}/slots?${params.toString()}`)
      .then((r) => r.json())
      .then((res) => {
        const fetched: SlotItem[] = res.slots || [];
        setSlots(fetched);
        if (initialTimeParam) {
          const matched = fetched.find((s) => s.startTime === initialTimeParam);
          if (matched) setSelectedSlot(matched);
        }
      })
      .catch(() => setSlots([]))
      .finally(() => setSlotsLoading(false));
  }, [slug, selectedService, selectedStaffId, selectedDate, initialTimeParam]);

  const categories = useMemo(() => {
    if (!data?.services) return ['All'];
    const set = new Set<string>(data.services.map((s: ServiceItem) => s.category));
    return ['All', ...Array.from(set)];
  }, [data]);

  const filteredServices: ServiceItem[] = useMemo(() => {
    if (!data?.services) return [];
    if (selectedCategory === 'All') return data.services;
    return data.services.filter((s: ServiceItem) => s.category === selectedCategory);
  }, [data, selectedCategory]);

  const eligibleStaff: StaffItem[] = useMemo(() => {
    if (!data?.staff || !selectedService) return [];
    if (!selectedService.staffIds?.length) return data.staff;
    return data.staff.filter((m: StaffItem) => selectedService.staffIds.includes(m.id));
  }, [data, selectedService]);

  const quickDates = useMemo(() => {
    return Array.from({ length: 10 }, (_, idx) => {
      const iso = getTodayDateString(idx);
      const [y, m, d] = iso.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1, d));
      return {
        iso,
        weekday: DAY_SHORT[dt.getUTCDay()],
        dayNum: d,
      };
    });
  }, []);

  const payableAmount = useMemo(() => {
    if (!selectedService) return 0;
    if (paymentOption === 'FULL') return selectedService.priceInr;
    if (paymentOption === 'ADVANCE') {
      const pct = data?.settings?.advancePaymentPercent || 25;
      return Math.round((selectedService.priceInr * pct) / 100);
    }
    return 0;
  }, [selectedService, paymentOption, data]);

  const handleProceedToDetails = () => {
    setFormError('');
    if (!selectedService || !selectedSlot) {
      setFormError('Please select a service, date, and available time slot first.');
      return;
    }
    setStep('details');
  };

  const handleProceedToReview = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (customerName.trim().length < 2) {
      setFormError('Please enter your full name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (customerPhone.trim().length < 7) {
      setFormError('Please enter a valid phone number.');
      return;
    }
    setStep('review');
  };

  const handleConfirmBooking = async () => {
    if (!selectedService || !selectedSlot) return;
    setSubmitting(true);
    setFormError('');
    try {
      const payload = {
        serviceId: selectedService.id,
        staffId: selectedStaffId,
        date: selectedDate,
        startTime: selectedSlot.startTime,
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        customerNotes: customerNotes.trim(),
        paymentOption,
      };
      const res = await apiFetch(`/api/public/businesses/${encodeURIComponent(slug)}/bookings`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.paymentOrder) {
        setPendingPaymentOrder(res.paymentOrder);
        setPendingBookingRef(res.appointment.referenceCode);
      } else {
        navigate(`/book/${slug}/confirmation/${res.appointment.referenceCode}`);
      }
    } catch (err: any) {
      setFormError(err?.message || 'Could not reserve this time slot.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSandboxPayment = async (outcome: 'SUCCESS' | 'FAIL') => {
    if (!pendingPaymentOrder) return;
    setPaymentBusy(true);
    setPaymentError('');
    try {
      if (outcome === 'FAIL') {
        await fetch('/api/public/payments/fail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            razorpayOrderId: pendingPaymentOrder.orderId,
            reason: 'Simulated payment decline in sandbox checkout',
          }),
        });
        setPaymentError('Payment failed. Your slot hold has been released and a notification was logged.');
        setPendingPaymentOrder(null);
        // Refresh available slots
        setStep('select');
        setSelectedSlot(null);
        return;
      }

      // 1. Obtain sandbox signed payment credentials
      const simRes = await fetch('/api/public/payments/sandbox-simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId: pendingPaymentOrder.orderId, outcome: 'SUCCESS' }),
      });
      const sim = await simRes.json();
      if (!simRes.ok) throw new Error(sim.error || 'Sandbox checkout failed');

      // 2. Verify HMAC-SHA256 payment signature on the server
      const verifyRes = await fetch('/api/public/payments/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          razorpayOrderId: sim.orderId,
          razorpayPaymentId: sim.paymentId,
          razorpaySignature: sim.signature,
        }),
      });
      const verified = await verifyRes.json();
      if (!verifyRes.ok) throw new Error(verified.error || 'Signature verification failed');

      setPendingPaymentOrder(null);
      navigate(`/book/${slug}/confirmation/${pendingBookingRef}`);
    } catch (err: any) {
      setPaymentError(err?.message || 'Payment could not be verified.');
    } finally {
      setPaymentBusy(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewStatus('');
    try {
      const res = await fetch(`/api/public/businesses/${encodeURIComponent(slug)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: reviewName,
          serviceName: selectedService?.name || '',
          rating: reviewRating,
          comment: reviewComment,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to submit review');
      setData((prev: any) => ({ ...prev, reviews: [json.review, ...(prev.reviews || [])] }));
      setReviewName('');
      setReviewComment('');
      setReviewStatus('Thank you — your review is now published.');
    } catch (err: any) {
      setReviewStatus(err.message);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16]">
        <PublicNavbar />
        <div className="max-w-5xl mx-auto px-6 py-16 space-y-6">
          <div className="h-56 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          <div className="h-96 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !data?.business) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16]">
        <PublicNavbar />
        <div className="max-w-xl mx-auto px-6 py-24 text-center">
          <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
            Booking page unavailable
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
            {error || 'We could not find this business.'}
          </p>
          <Button className="mt-6" onClick={() => navigate('/')}>
            Return to BookEase
          </Button>
        </div>
      </div>
    );
  }

  const biz = data.business;
  const settings = data.settings;
  const assignedStaffName = selectedStaffId
    ? eligibleStaff.find((m) => m.id === selectedStaffId)?.name
    : selectedSlot
      ? data.staff.find((m: StaffItem) => m.id === selectedSlot.assignedStaffId)?.name || 'First available specialist'
      : 'Any available specialist';

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F9] dark:bg-[#060A13] text-slate-950 dark:text-slate-50">
      <PublicNavbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-10">
        {/* Business Profile Header */}
        <Card className="overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-5 aspect-[16/10] lg:aspect-auto min-h-[220px]">
              <MediaImage
                src={biz.coverUrl}
                alt={biz.name}
                fallbackTitle={biz.name}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2 font-medium">
                    <span className="font-bold text-indigo-700 dark:text-indigo-400">
                      {biz.businessType}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{biz.timezone}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">/book/{biz.slug}</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleCopyBookingLink}
                    className="h-8 px-2.5 text-xs"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUrl ? 'Link copied' : 'Share link'}</span>
                  </Button>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-950 dark:text-white mt-2">
                  {biz.name}
                </h1>
                <p className="text-sm text-slate-700 dark:text-slate-200 mt-2.5 leading-relaxed">
                  {biz.description}
                </p>
                {settings?.customBannerText && (
                  <p className="mt-4 text-xs font-medium text-indigo-800 dark:text-indigo-200 bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 px-3.5 py-2 rounded-[5px]">
                    {settings.customBannerText}
                  </p>
                )}
              </div>

              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-700/80 flex flex-wrap gap-x-6 gap-y-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  {biz.address}
                  {biz.city ? `, ${biz.city}` : ''}
                </span>
                {biz.phone && (
                  <span className="inline-flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                    {biz.phone}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  {biz.email}
                </span>
              </div>
            </div>
          </div>
        </Card>

        {/* Booking Workspace: Left Flow + Right Sticky Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8 space-y-6">
            {/* Stepper Header */}
            <div className="flex items-center gap-2 text-xs font-medium border-b border-slate-200 dark:border-slate-800 pb-4">
              {[
                { key: 'select', label: '1. Service & Time' },
                { key: 'details', label: '2. Your Details' },
                { key: 'review', label: '3. Review & Confirm' },
              ].map((s, idx) => (
                <React.Fragment key={s.key}>
                  <button
                    type="button"
                    onClick={() => {
                      if (s.key === 'select') setStep('select');
                      if (s.key === 'details' && selectedService && selectedSlot) setStep('details');
                    }}
                    className={`whitespace-nowrap transition-colors ${
                      step === s.key
                        ? 'text-indigo-600 dark:text-indigo-400 font-semibold'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                  {idx < 2 && <span className="text-slate-300 dark:text-slate-700">/</span>}
                </React.Fragment>
              ))}
            </div>

            {paymentError && (
              <div
                role="alert"
                className="p-4 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 text-sm text-rose-700 dark:text-rose-300"
              >
                {paymentError}
              </div>
            )}

            {step === 'select' && (
              <div className="space-y-8">
                {/* 1. Service Selection */}
                <section>
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                      Select a service
                    </h2>
                    {categories.length > 2 && (
                      <div className="flex items-center gap-1.5 p-1 bg-slate-200/80 dark:bg-slate-800 rounded-[6px] overflow-x-auto">
                        {categories.map((cat) => (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => setSelectedCategory(cat)}
                            className={`btn-3d px-3 py-1.5 text-xs font-semibold rounded-[5px] whitespace-nowrap ${
                              selectedCategory === cat
                                ? 'btn-3d-primary'
                                : 'btn-3d-ghost text-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {filteredServices.map((svc) => {
                      const active = selectedService?.id === svc.id;
                      return (
                        <button
                          key={svc.id}
                          type="button"
                          onClick={() => {
                            setSelectedService(svc);
                            setSelectedStaffId(null);
                          }}
                          className={`btn-3d-tile text-left p-4 rounded-[5px] border ${
                            active
                              ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/50 shadow-[0_3px_0_#4338CA]'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:border-slate-400 dark:hover:border-slate-500'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="font-bold text-sm text-slate-950 dark:text-white">
                              {svc.name}
                            </span>
                            <span className="font-mono tabular-nums text-sm font-bold text-slate-950 dark:text-white shrink-0">
                              {formatInr(svc.priceInr)}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 line-clamp-2">
                            {svc.description}
                          </p>
                          <div className="mt-3 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-2 font-mono tabular-nums">
                            <span>{svc.durationMinutes} min</span>
                            <span aria-hidden="true">·</span>
                            <span>{svc.category}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* 2. Staff Selection */}
                {selectedService && eligibleStaff.length > 0 && (
                  <section>
                    <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white mb-4">
                      Choose a specialist
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => setSelectedStaffId(null)}
                        className={`btn-3d-tile p-3.5 rounded-[5px] border text-left flex items-center gap-3 ${
                          selectedStaffId === null
                            ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/50 shadow-[0_3px_0_#4338CA]'
                            : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:border-slate-400 dark:hover:border-slate-500'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-full bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                          <User className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-slate-950 dark:text-white truncate">
                            Any available
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300">
                            Earliest opening
                          </div>
                        </div>
                      </button>

                      {eligibleStaff.map((member) => {
                        const active = selectedStaffId === member.id;
                        return (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() => setSelectedStaffId(member.id)}
                            className={`btn-3d-tile p-3.5 rounded-[5px] border text-left flex items-center gap-3 ${
                              active
                                ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/50 shadow-[0_3px_0_#4338CA]'
                                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111827] hover:border-slate-400 dark:hover:border-slate-500'
                            }`}
                          >
                            <MediaImage
                              src={member.avatarUrl}
                              alt={member.name}
                              fallbackTitle={member.name}
                              className="w-10 h-10 rounded-full shrink-0 text-xs"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-950 dark:text-white truncate">
                                {member.name}
                              </div>
                              <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                                {member.roleTitle}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 3. Date & Available Slots */}
                {selectedService && (
                  <section>
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                      <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                        Select date & time
                      </h2>
                      <div className="flex items-center gap-2">
                        <label htmlFor="booking-date-input" className="sr-only">
                          Choose custom date
                        </label>
                        <input
                          id="booking-date-input"
                          type="date"
                          value={selectedDate}
                          min={getTodayDateString(0)}
                          onChange={(e) => setSelectedDate(e.target.value)}
                          className="h-9 px-3 text-xs font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100"
                        />
                      </div>
                    </div>

                    {/* Quick 10-day strip */}
                    <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 mb-5">
                      {quickDates.map((d) => {
                        const active = selectedDate === d.iso;
                        return (
                          <button
                            key={d.iso}
                            type="button"
                            onClick={() => setSelectedDate(d.iso)}
                            className={`btn-3d py-2.5 px-1 rounded-[5px] text-center ${
                              active ? 'btn-3d-primary' : 'btn-3d-outline'
                            }`}
                          >
                            <div className="text-[11px] opacity-85">{d.weekday}</div>
                            <div className="font-mono tabular-nums text-sm font-bold mt-0.5">
                              {d.dayNum}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Time Slots Grid */}
                    <Card className="p-5">
                      <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-4">
                        <span>{formatFullDate(selectedDate)}</span>
                        <span className="font-mono">{biz.timezone}</span>
                      </div>

                      {slotsLoading ? (
                        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                          {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                            <div
                              key={i}
                              className="h-10 rounded-[5px] bg-slate-200 dark:bg-slate-800 animate-pulse"
                            />
                          ))}
                        </div>
                      ) : slots.length === 0 ? (
                        <div className="py-8 text-center text-sm text-slate-600 dark:text-slate-300">
                          No available slots on {formatShortDate(selectedDate)}. Try another day or select &quot;Any available&quot; specialist.
                        </div>
                      ) : (
                        <div
                          className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5"
                          data-testid="available-slots-grid"
                        >
                          {slots.map((slot) => {
                            const active = selectedSlot?.startTime === slot.startTime;
                            return (
                              <button
                                key={slot.startTime}
                                type="button"
                                onClick={() => setSelectedSlot(slot)}
                                className={`btn-3d h-10 px-2 rounded-[5px] text-xs font-mono tabular-nums font-semibold whitespace-nowrap ${
                                  active ? 'btn-3d-primary' : 'btn-3d-outline'
                                }`}
                              >
                                {formatTimeDisplay(slot.startTime)}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </Card>

                    {formError && (
                      <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400 mt-3">
                        {formError}
                      </p>
                    )}

                    <div className="mt-5 flex justify-end">
                      <Button
                        size="lg"
                        onClick={handleProceedToDetails}
                        disabled={!selectedService || !selectedSlot}
                      >
                        Continue to your details
                      </Button>
                    </div>
                  </section>
                )}
              </div>
            )}

            {step === 'details' && (
              <Card className="p-6">
                <div className="flex items-center justify-between mb-5">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                      Enter your details
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Book as a guest or use your signed-in BookEase profile.
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setStep('select')}>
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Change time
                  </Button>
                </div>

                <form onSubmit={handleProceedToReview} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="bk-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Full name
                      </label>
                      <Input
                        id="bk-name"
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Priya Sharma"
                      />
                    </div>
                    <div>
                      <label htmlFor="bk-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                        Mobile number
                      </label>
                      <Input
                        id="bk-phone"
                        type="tel"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="bk-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Email address (confirmation & receipt sent here)
                    </label>
                    <Input
                      id="bk-email"
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="priya@example.com"
                    />
                  </div>

                  <div>
                    <label htmlFor="bk-notes" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                      Notes for your specialist (optional)
                    </label>
                    <Textarea
                      id="bk-notes"
                      rows={3}
                      value={customerNotes}
                      onChange={(e) => setCustomerNotes(e.target.value)}
                      placeholder="Any preferences, allergies, or arrival notes..."
                    />
                  </div>

                  {formError && (
                    <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                      {formError}
                    </p>
                  )}

                  <div className="pt-2 flex justify-end gap-3">
                    <Button type="button" variant="outline" onClick={() => setStep('select')}>
                      Back
                    </Button>
                    <Button type="submit" size="lg">
                      Review booking
                    </Button>
                  </div>
                </form>
              </Card>
            )}

            {step === 'review' && selectedService && selectedSlot && (
              <Card className="p-6 space-y-6">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    Review & payment
                  </h2>
                  <Button variant="ghost" size="sm" onClick={() => setStep('details')}>
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Edit details
                  </Button>
                </div>

                <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Service</dt>
                    <dd className="font-semibold text-right">{selectedService.name}</dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Specialist</dt>
                    <dd className="text-right">{assignedStaffName}</dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Date & Time</dt>
                    <dd className="font-mono tabular-nums text-right">
                      {formatShortDate(selectedDate)} · {formatTimeDisplay(selectedSlot.startTime)} –{' '}
                      {formatTimeDisplay(selectedSlot.endTime)}
                    </dd>
                  </div>
                  <div className="py-3 flex justify-between gap-4">
                    <dt className="text-slate-500 dark:text-slate-400">Guest</dt>
                    <dd className="text-right">
                      {customerName} ({customerEmail})
                    </dd>
                  </div>
                </dl>

                {/* Payment Option Selection */}
                {selectedService.priceInr > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Payment option ({data.paymentGateway?.mode === 'LIVE' ? 'Razorpay Live' : 'Razorpay Sandbox Mode'})
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {settings?.paymentRequirement !== 'PAY_LATER' && (
                        <button
                          type="button"
                          onClick={() => setPaymentOption('FULL')}
                          className={`btn-3d-tile p-3.5 rounded-[5px] border text-left ${
                            paymentOption === 'FULL'
                              ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/50 shadow-[0_3px_0_#4338CA]'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1424]'
                          }`}
                        >
                          <div className="text-xs font-bold">Pay full now</div>
                          <div className="font-mono tabular-nums text-base font-bold mt-1">
                            {formatInr(selectedService.priceInr)}
                          </div>
                        </button>
                      )}

                      {(settings?.paymentRequirement === 'OPTIONAL' ||
                        settings?.paymentRequirement === 'ADVANCE') && (
                        <button
                          type="button"
                          onClick={() => setPaymentOption('ADVANCE')}
                          className={`btn-3d-tile p-3.5 rounded-[5px] border text-left ${
                            paymentOption === 'ADVANCE'
                              ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/50 shadow-[0_3px_0_#4338CA]'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1424]'
                          }`}
                        >
                          <div className="text-xs font-bold">
                            Pay {settings?.advancePaymentPercent || 25}% advance
                          </div>
                          <div className="font-mono tabular-nums text-base font-bold mt-1">
                            {formatInr(
                              Math.round(
                                (selectedService.priceInr * (settings?.advancePaymentPercent || 25)) /
                                  100
                              )
                            )}
                          </div>
                        </button>
                      )}

                      {(settings?.paymentRequirement === 'OPTIONAL' ||
                        settings?.paymentRequirement === 'PAY_LATER') && (
                        <button
                          type="button"
                          onClick={() => setPaymentOption('PAY_LATER')}
                          className={`btn-3d-tile p-3.5 rounded-[5px] border text-left ${
                            paymentOption === 'PAY_LATER'
                              ? 'border-indigo-600 dark:border-indigo-400 bg-indigo-50/80 dark:bg-indigo-950/50 shadow-[0_3px_0_#4338CA]'
                              : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1424]'
                          }`}
                        >
                          <div className="text-xs font-bold">Pay at venue</div>
                          <div className="font-mono tabular-nums text-base font-bold mt-1">
                            ₹0 now
                          </div>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {settings?.cancellationPolicy && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Policy: {settings.cancellationPolicy} {settings.reschedulingPolicy}
                  </p>
                )}

                {formError && (
                  <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                    {formError}
                  </p>
                )}

                <div className="flex justify-end">
                  <Button size="lg" onClick={handleConfirmBooking} disabled={submitting}>
                    {submitting
                      ? 'Reserving slot...'
                      : payableAmount > 0
                        ? `Proceed to pay ${formatInr(payableAmount)}`
                        : 'Confirm appointment'}
                  </Button>
                </div>
              </Card>
            )}
          </div>

          {/* Sticky Booking Summary Sidebar */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-6">
            <Card className="p-6">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Booking summary
              </h3>
              {selectedService ? (
                <div className="mt-4 space-y-3 text-sm">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {selectedService.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                      {selectedService.durationMinutes} min · {formatInr(selectedService.priceInr)}
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                    <div className="flex items-center gap-2">
                      <User className="w-3.5 h-3.5 text-slate-400" />
                      <span>{assignedStaffName}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 text-slate-400" />
                      <span>{formatShortDate(selectedDate)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      <span className="font-mono tabular-nums">
                        {selectedSlot
                          ? `${formatTimeDisplay(selectedSlot.startTime)} – ${formatTimeDisplay(selectedSlot.endTime)}`
                          : 'Select a time slot'}
                      </span>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs text-slate-500 dark:text-slate-400">Total price</span>
                    <span className="font-mono tabular-nums text-base font-bold text-slate-900 dark:text-white">
                      {formatInr(selectedService.priceInr)}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">
                  Select a service to view real-time availability.
                </p>
              )}
            </Card>

            {/* Working Hours Card */}
            {data.workingHours?.length > 0 && (
              <Card className="p-6">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mb-3">
                  Opening hours
                </h3>
                <div className="space-y-1.5 text-xs">
                  {data.workingHours.map((h: any) => (
                    <div key={h.dayOfWeek} className="flex justify-between">
                      <span className="text-slate-500 dark:text-slate-400">
                        {DAY_SHORT[h.dayOfWeek]}
                      </span>
                      <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {h.isOpen ? `${h.startTime} – ${h.endTime}` : 'Closed'}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </aside>
        </div>

        {/* Customer Reviews Section */}
        {settings?.showReviews !== false && (
          <section className="pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-4">
              <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                Client reviews ({data.reviews?.length || 0})
              </h2>
              {data.reviews?.length > 0 ? (
                <div className="space-y-4">
                  {data.reviews.map((rev: any) => (
                    <Card key={rev.id} className="p-5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-semibold text-sm text-slate-900 dark:text-white">
                          {rev.customerName}
                        </div>
                        <div className="flex items-center gap-0.5 text-amber-500" aria-label={`${rev.rating} out of 5 stars`}>
                          {Array.from({ length: rev.rating }).map((_, i) => (
                            <Star key={i} className="w-3.5 h-3.5 fill-current" />
                          ))}
                        </div>
                      </div>
                      {rev.serviceName && (
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {rev.serviceName}
                        </div>
                      )}
                      <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                        {rev.comment}
                      </p>
                    </Card>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No reviews published yet.
                </p>
              )}
            </div>

            <div className="lg:col-span-5">
              <Card className="p-6">
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Leave a review
                </h3>
                <form onSubmit={handleReviewSubmit} className="mt-4 space-y-3.5">
                  <div>
                    <label htmlFor="rev-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Your name
                    </label>
                    <Input
                      id="rev-name"
                      value={reviewName}
                      onChange={(e) => setReviewName(e.target.value)}
                      placeholder="Your name"
                    />
                  </div>
                  <div>
                    <label htmlFor="rev-rating" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Rating
                    </label>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          aria-label={`Rate ${star} stars`}
                          onClick={() => setReviewRating(star)}
                          className={`p-1 rounded ${
                            star <= reviewRating
                              ? 'text-amber-500'
                              : 'text-slate-300 dark:text-slate-700'
                          }`}
                        >
                          <Star className="w-4 h-4 fill-current" />
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label htmlFor="rev-comment" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Experience
                    </label>
                    <Textarea
                      id="rev-comment"
                      rows={3}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share your feedback..."
                    />
                  </div>
                  {reviewStatus && (
                    <p className="text-xs text-indigo-600 dark:text-indigo-400">{reviewStatus}</p>
                  )}
                  <Button type="submit" variant="outline" size="sm">
                    Publish review
                  </Button>
                </form>
              </Card>
            </div>
          </section>
        )}
      </main>

      {/* Razorpay Checkout Modal */}
      <Modal
        open={Boolean(pendingPaymentOrder)}
        onClose={() => setPendingPaymentOrder(null)}
        title="Razorpay Verified Checkout"
        description={
          pendingPaymentOrder?.provider === 'RAZORPAY_SANDBOX'
            ? 'Sandbox mode active (configure RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET for live payments). Server HMAC-SHA256 verification runs on completion.'
            : 'Complete your payment securely via Razorpay.'
        }
      >
        {pendingPaymentOrder && (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Business</span>
                <span className="font-semibold">{biz.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Order reference</span>
                <span className="font-mono text-xs">{pendingPaymentOrder.orderId}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Amount due</span>
                <span className="font-mono tabular-nums font-bold text-base">
                  {formatInr(pendingPaymentOrder.amountInr)}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Your slot is held for 15 minutes while payment signature is verified.</span>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                className="flex-1"
                disabled={paymentBusy}
                onClick={() => handleSandboxPayment('SUCCESS')}
              >
                <CreditCard className="w-4 h-4" />
                {paymentBusy ? 'Verifying signature...' : `Pay ${formatInr(pendingPaymentOrder.amountInr)} (Verify)`}
              </Button>
              <Button
                variant="outline"
                disabled={paymentBusy}
                onClick={() => handleSandboxPayment('FAIL')}
              >
                Simulate Failure
              </Button>
            </div>
          </div>
        )}
      </Modal>

      <PublicFooter />
    </div>
  );
}

export function BookingConfirmationPage({
  slug,
  referenceCode,
}: {
  slug: string;
  referenceCode: string;
}) {
  const { navigate } = useRouter();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/public/bookings/${encodeURIComponent(referenceCode)}`)
      .then((r) => r.json())
      .then((res) => setData(res))
      .finally(() => setLoading(false));
  }, [referenceCode]);

  const handleDownloadReceipt = () => {
    if (!data?.appointment) return;
    const appt = data.appointment;
    const pay = data.payments?.[0];
    const lines = [
      `BOOKEASE OFFICIAL RECEIPT`,
      `====================================`,
      `Business: ${data.business?.name || ''}`,
      `Address: ${data.business?.address || ''} ${data.business?.city || ''}`,
      `Booking Reference: ${appt.referenceCode}`,
      `Receipt Number: ${pay?.receiptNumber || 'PAY-AT-VENUE'}`,
      `------------------------------------`,
      `Customer: ${appt.customerName}`,
      `Email: ${appt.customerEmail}`,
      `Service: ${data.service?.name || ''}`,
      `Specialist: ${data.staff?.name || ''}`,
      `Date: ${appt.date}`,
      `Time: ${formatTimeDisplay(appt.startTime)} - ${formatTimeDisplay(appt.endTime)} (${appt.timezone})`,
      `------------------------------------`,
      `Service Price: INR ${appt.priceInr}`,
      `Amount Paid: INR ${appt.amountPaidInr}`,
      `Payment Status: ${appt.paymentStatus}`,
      `Booking Status: ${appt.status}`,
      pay?.razorpayPaymentId ? `Transaction ID: ${pay.razorpayPaymentId}` : '',
    ].filter(Boolean);

    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `BookEase-Receipt-${appt.referenceCode}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#090D16]">
      <PublicNavbar />
      <main className="flex-1 max-w-2xl w-full mx-auto px-6 py-12">
        {loading ? (
          <div className="h-80 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        ) : !data?.appointment ? (
          <Card className="p-8 text-center">
            <h1 className="font-display text-xl font-bold">Booking reference not found</h1>
            <Button className="mt-4" onClick={() => navigate(`/book/${slug}`)}>
              Return to booking page
            </Button>
          </Card>
        ) : (
          <Card className="p-8 space-y-6">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  Appointment confirmed
                </h1>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                  A confirmation email has been sent to{' '}
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {data.appointment.customerEmail}
                  </span>
                  .
                </p>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Booking reference</div>
                <div className="font-mono text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                  {data.appointment.referenceCode}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs text-slate-500 dark:text-slate-400">Status</div>
                <div className="mt-0.5">
                  <StatusLabel status={data.appointment.status} />
                </div>
              </div>
            </div>

            <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Business</dt>
                <dd className="font-semibold text-right">{data.business?.name}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Service</dt>
                <dd className="font-medium text-right">{data.service?.name}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Specialist</dt>
                <dd className="text-right">{data.staff?.name}</dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Date & time</dt>
                <dd className="font-mono tabular-nums text-right">
                  {formatFullDate(data.appointment.date)} ·{' '}
                  {formatTimeDisplay(data.appointment.startTime)}
                </dd>
              </div>
              <div className="py-3 flex justify-between gap-4">
                <dt className="text-slate-500 dark:text-slate-400">Payment</dt>
                <dd className="text-right space-x-2">
                  <span className="font-mono tabular-nums font-semibold">
                    {formatInr(data.appointment.amountPaidInr)} / {formatInr(data.appointment.priceInr)}
                  </span>
                  <StatusLabel status={data.appointment.paymentStatus} />
                </dd>
              </div>
            </dl>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              <Button variant="outline" onClick={handleDownloadReceipt}>
                <Download className="w-4 h-4" />
                Download receipt
              </Button>
              <div className="flex items-center gap-3">
                <Link
                  to={`/book/${slug}`}
                  className="text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                >
                  Book another
                </Link>
                <Button onClick={() => navigate('/customer')}>View my bookings</Button>
              </div>
            </div>
          </Card>
        )}
      </main>
      <PublicFooter />
    </div>
  );
}
