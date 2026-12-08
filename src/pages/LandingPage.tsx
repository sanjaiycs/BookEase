import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  CalendarCheck,
  Check,
  Clock,
  Coffee,
  CreditCard,
  Download,
  Mail,
  Search,
  ShieldCheck,
  TrendingUp,
  Users,
} from 'lucide-react';
import { PublicFooter, PublicNavbar } from '../components/PublicNavbar';
import { SchedulingScene3D } from '../components/SchedulingScene3D';
import { Button, Card, Input, MediaImage } from '../components/ui/primitives';
import { Link, useRouter } from '../lib/router';
import { formatInr } from '../lib/cn';

const SMOOTH_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface PublicBusiness {
  id: number;
  slug: string;
  name: string;
  businessType: string;
  description: string;
  city: string;
  address: string;
  coverUrl: string;
}

interface PlanItem {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  priceInr: number;
  maxBookingsPerMonth: number | null;
  maxServices: number | null;
  maxStaff: number | null;
  features: string[];
}

export function LandingPage({ initialSection }: { initialSection?: 'features' | 'pricing' }) {
  const { navigate } = useRouter();
  const [businesses, setBusinesses] = useState<PublicBusiness[]>([]);
  const [plans, setPlans] = useState<PlanItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Interactive directory filter & search
  const [selectedIndustry, setSelectedIndustry] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Interactive pricing cadence & ROI calculator
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const [monthlyBookings, setMonthlyBookings] = useState<number>(220);
  const [avgTicketInr, setAvgTicketInr] = useState<number>(1200);
  const [noShowRatePct, setNoShowRatePct] = useState<number>(16);

  const industries = useMemo(() => {
    const types = new Set<string>(businesses.map((b) => b.businessType).filter(Boolean));
    return ['All', ...Array.from(types)];
  }, [businesses]);

  const filteredBusinesses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return businesses.filter((b) => {
      const matchesType = selectedIndustry === 'All' || b.businessType === selectedIndustry;
      const matchesQuery =
        !q ||
        b.name.toLowerCase().includes(q) ||
        b.businessType.toLowerCase().includes(q) ||
        (b.city || '').toLowerCase().includes(q) ||
        (b.description || '').toLowerCase().includes(q);
      return matchesType && matchesQuery;
    });
  }, [businesses, selectedIndustry, searchQuery]);

  // Live ROI metrics (65% reduction in no-shows via deposits + reminders; ~4.5 min admin saved per booking)
  const roiMetrics = useMemo(() => {
    const monthlyNoShows = monthlyBookings * (noShowRatePct / 100);
    const preventedNoShows = Math.round(monthlyNoShows * 0.65);
    const recoveredRevenueInr = preventedNoShows * avgTicketInr;
    const hoursSavedPerMonth = Math.round((monthlyBookings * 4.5) / 60);
    const recommendedTier =
      monthlyBookings <= 100
        ? 'Starter'
        : monthlyBookings <= 600
          ? 'Professional'
          : 'Business';
    return {
      preventedNoShows,
      recoveredRevenueInr,
      hoursSavedPerMonth,
      recommendedTier,
    };
  }, [monthlyBookings, avgTicketInr, noShowRatePct]);

  useEffect(() => {
    Promise.all([
      fetch('/api/public/businesses').then((r) => r.json()),
      fetch('/api/public/plans').then((r) => r.json()),
    ])
      .then(([bizRes, planRes]) => {
        setBusinesses(bizRes.businesses || []);
        setPlans(planRes.plans || []);
      })
      .catch((err) => console.error('Failed to load landing data:', err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (initialSection) {
      const el = document.getElementById(initialSection);
      if (el) {
        setTimeout(() => el.scrollIntoView({ behavior: 'smooth' }), 80);
      }
    }
  }, [initialSection, loading]);

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F9] dark:bg-[#060A13] text-slate-950 dark:text-slate-50">
      <PublicNavbar />

      <main className="flex-1">
        {/* Hero Split with Interactive Three.js 3D Showcase */}
        <section className="max-w-6xl mx-auto px-6 pt-14 pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: SMOOTH_EASE }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-xs font-bold text-indigo-700 dark:text-indigo-400 tracking-wide">
                Multi-Tenant Scheduling Infrastructure
              </p>
              <h1 className="font-display text-[clamp(2.25rem,4vw,3.5rem)] font-extrabold tracking-tight text-slate-950 dark:text-white leading-[1.08] mt-3">
                Appointment booking built for busy service businesses.
              </h1>
              <p className="text-base text-slate-700 dark:text-slate-200 mt-5 leading-relaxed max-w-xl">
                Launch an isolated booking page in minutes. BookEase coordinates staff availability, enforces buffer times, verifies Razorpay payments, and delivers branded confirmations automatically.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Button size="lg" onClick={() => navigate('/register')}>
                  Create business workspace
                  <ArrowRight className="w-4 h-4" />
                </Button>
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => navigate('/book/urban-salon')}
                >
                  Try live booking page
                </Button>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                <span>14-day free trial</span>
                <span aria-hidden="true">·</span>
                <span>Clinics, salons, gyms & consultants</span>
                <span aria-hidden="true">·</span>
                <span>Zero double bookings</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.65, delay: 0.08, ease: SMOOTH_EASE }}
              className="lg:col-span-6"
            >
              <SchedulingScene3D
                tenants={businesses}
                onBookSlot={(slug, serviceId, date, time) =>
                  navigate(
                    `/book/${encodeURIComponent(slug)}?serviceId=${serviceId}&date=${encodeURIComponent(date)}&time=${encodeURIComponent(time)}`
                  )
                }
              />
            </motion.div>
          </div>

          {/* Quantified Proof Strip (full-width below hero split) */}
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, ease: SMOOTH_EASE }}
            className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-300 dark:bg-slate-700 border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden shadow-xs"
          >
            {[
              { value: '0%', label: 'Double-booking conflicts with transactional locks' },
              { value: '< 45s', label: 'Average customer booking checkout duration' },
              { value: '15 min', label: 'Automatic hold expiry on abandoned payments' },
              { value: '100%', label: 'Tenant-isolated calendars, CRM & payouts' },
            ].map((stat) => (
              <div key={stat.label} className="bg-white dark:bg-[#111827] px-6 py-5">
                <div className="font-mono tabular-nums text-2xl font-bold text-slate-950 dark:text-white">
                  {stat.value}
                </div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mt-1 leading-snug">
                  {stat.label}
                </p>
              </div>
            ))}
          </motion.div>
        </section>

        {/* Live Multi-Tenant Booking Pages */}
        <section className="max-w-6xl mx-auto px-6 py-14 border-t border-slate-300/90 dark:border-slate-800">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Explore live multi-tenant booking pages
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-2xl">
                Each business receives its own public URL, isolated availability rules, staff rosters, and payment policies on the same BookEase platform.
              </p>
            </div>
            <Link
              to="/login"
              className="text-sm font-semibold text-indigo-700 dark:text-indigo-400 hover:underline whitespace-nowrap"
            >
              Sign in to demo dashboards →
            </Link>
          </div>

          {/* Interactive Directory Filter & Search Bar */}
          <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter businesses by industry">
              {industries.map((ind) => (
                <button
                  key={ind}
                  type="button"
                  role="tab"
                  aria-selected={selectedIndustry === ind}
                  onClick={() => setSelectedIndustry(ind)}
                  className={`btn-3d h-9 px-3.5 text-xs font-semibold rounded-[5px] ${
                    selectedIndustry === ind ? 'btn-3d-primary' : 'btn-3d-outline'
                  }`}
                >
                  {ind}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-72">
              <Search
                className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search business or city..."
                aria-label="Search live booking businesses"
                className="pl-9 h-9 text-xs"
              />
            </div>
          </div>

          <div className="mt-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            {loading
              ? [1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-80 rounded-xl bg-slate-100 dark:bg-slate-800/60 animate-pulse"
                  />
                ))
              : filteredBusinesses.length === 0 ? (
                  <Card className="md:col-span-3 p-8 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      No live booking pages match &ldquo;{searchQuery}&rdquo;.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setSelectedIndustry('All');
                        setSearchQuery('');
                      }}
                    >
                      Clear filters
                    </Button>
                  </Card>
                ) : filteredBusinesses.map((biz, idx) => (
                  <motion.div
                    key={biz.id}
                    initial={{ opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.12 }}
                    transition={{ duration: 0.45, delay: idx * 0.06, ease: SMOOTH_EASE }}
                    whileHover={{ y: -4 }}
                    className="h-full"
                  >
                  <Card className="overflow-hidden flex flex-col h-full transition-shadow duration-200 hover:shadow-md">
                    <div className="aspect-[4/3] w-full overflow-hidden border-b border-slate-200 dark:border-slate-800">
                      <MediaImage
                        src={biz.coverUrl}
                        alt={biz.name}
                        fallbackTitle={biz.name}
                        className="w-full h-full object-cover transition-transform duration-500 ease-out hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-5 flex-1 flex flex-col">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                        <span>{biz.businessType}</span>
                        <span aria-hidden="true">·</span>
                        <span>{biz.city || 'India'}</span>
                      </div>
                      <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mt-1.5">
                        {biz.name}
                      </h3>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 line-clamp-2 flex-1">
                        {biz.description}
                      </p>
                      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                          /book/{biz.slug}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => navigate(`/book/${biz.slug}`)}
                        >
                          Book now
                        </Button>
                      </div>
                    </div>
                  </Card>
                  </motion.div>
                ))}
          </div>
        </section>

        {/* Core Capabilities — Asymmetric Bento */}
        <section
          id="features"
          className="max-w-6xl mx-auto px-6 py-16 border-t border-slate-200/80 dark:border-slate-800/80"
        >
          <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Engineered for operational reliability
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-2xl">
            From concurrency-safe slot reservations to verified Razorpay settlements and automated Resend reminders.
          </p>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.12 }}
            transition={{ duration: 0.5, ease: SMOOTH_EASE }}
            className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-6"
          >
            <Card className="lg:col-span-7 p-7 transition-transform duration-200 hover:-translate-y-1">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mt-4">
                01. Concurrency-Safe Scheduling Engine
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                Slot availability is computed dynamically from business working hours, individual staff rosters, lunch breaks, holidays, service duration, and post-appointment buffer windows. PostgreSQL transactional advisory locks validate every booking before confirmation, while unpaid reservations expire automatically.
              </p>
            </Card>

            <Card className="lg:col-span-5 p-7 transition-transform duration-200 hover:-translate-y-1">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <CreditCard className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mt-4">
                02. Server-Verified Razorpay Checkout
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                Support full prepayment, configurable percentage deposits, or pay-at-venue bookings. Every Razorpay payment signature and webhook is validated via HMAC-SHA256 on the server with duplicate protection and downloadable receipts.
              </p>
            </Card>

            <Card className="lg:col-span-5 p-7 transition-transform duration-200 hover:-translate-y-1">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Mail className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mt-4">
                03. Branded Transactional Emails
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                Confirmations, cancellations, reschedules, payment receipts, and scheduled 24-hour reminders are sent with each business&apos;s branding and logged for full auditability.
              </p>
            </Card>

            <Card className="lg:col-span-7 p-7 transition-transform duration-200 hover:-translate-y-1">
              <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
              <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white mt-4">
                04. Role-Based Multi-Tenant Workspaces
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 leading-relaxed">
                Dedicated dashboards for Super Admins, Business Admins, and Customers. Every service, staff calendar, customer CRM note, and transaction is strictly scoped by tenant ID with full audit trails.
              </p>
            </Card>
          </motion.div>
        </section>

        {/* Pricing & Interactive ROI Calculator Section */}
        <section
          id="pricing"
          className="max-w-6xl mx-auto px-6 py-16 border-t border-slate-200/80 dark:border-slate-800/80"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Transparent pricing that scales with your calendar
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
                Start with a 14-day free trial. Upgrade or downgrade plans anytime from your Business Dashboard.
              </p>
            </div>

            {/* Interactive Monthly / Annual Switcher */}
            <div
              className="inline-flex items-center gap-1.5 p-1 rounded-[5px] bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 self-start"
              role="group"
              aria-label="Billing interval"
            >
              <button
                type="button"
                onClick={() => setBillingCycle('monthly')}
                className={`btn-3d h-8 px-3.5 text-xs font-semibold rounded-[5px] ${
                  billingCycle === 'monthly' ? 'btn-3d-primary' : 'btn-3d-ghost'
                }`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingCycle('annual')}
                className={`btn-3d h-8 px-3.5 text-xs font-semibold rounded-[5px] ${
                  billingCycle === 'annual' ? 'btn-3d-primary' : 'btn-3d-ghost'
                }`}
              >
                Annual (Save 20%)
              </button>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 md:grid-cols-3 gap-6">
            {plans.map((plan) => {
              const isHighlighted =
                plan.name.toLowerCase() === roiMetrics.recommendedTier.toLowerCase() ||
                (plans.length > 0 && plan.slug === 'professional' && roiMetrics.recommendedTier === 'Professional');
              const displayPrice =
                billingCycle === 'annual' ? Math.round(plan.priceInr * 0.8) : plan.priceInr;
              return (
                <Card
                  key={plan.id}
                  className={`p-7 flex flex-col transition-all duration-200 ${
                    isHighlighted
                      ? 'border-indigo-600 dark:border-indigo-400 ring-1 ring-indigo-500/25'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                      {plan.tagline}
                    </div>
                    {plan.name.toLowerCase() === roiMetrics.recommendedTier.toLowerCase() && (
                      <span className="text-[11px] font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        Best match
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white mt-1">
                    {plan.name}
                  </h3>
                  <div className="mt-4 flex items-baseline gap-1.5">
                    <span className="font-mono tabular-nums text-3xl font-bold text-slate-900 dark:text-white">
                      {formatInr(displayPrice)}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      / mo {billingCycle === 'annual' ? '(billed yearly)' : ''}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-3">
                    {plan.description}
                  </p>

                  <ul className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-300 flex-1">
                    {(plan.features || []).map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <Check className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="mt-8">
                    <Button
                      variant={isHighlighted ? 'primary' : 'outline'}
                      className="w-full"
                      onClick={() => navigate('/register')}
                    >
                      Start {plan.name} trial
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Interactive Revenue & No-Show Recovery Calculator */}
          <Card className="mt-10 p-6 sm:p-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-7 space-y-5">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                    <TrendingUp className="w-4 h-4" aria-hidden="true" />
                    <span>Interactive Revenue Simulator</span>
                  </div>
                  <h3 className="font-display text-xl font-bold text-slate-950 dark:text-white mt-1.5">
                    Estimate how much revenue BookEase recovers each month
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                    Adjust your booking volume and no-show rate to see the impact of automated reminders and upfront Razorpay deposits.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                      <label htmlFor="roi-bookings" className="text-slate-800 dark:text-slate-200">
                        Monthly appointments
                      </label>
                      <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400 font-bold">
                        {monthlyBookings} / mo
                      </span>
                    </div>
                    <input
                      id="roi-bookings"
                      type="range"
                      min={40}
                      max={1200}
                      step={20}
                      value={monthlyBookings}
                      onChange={(e) => setMonthlyBookings(Number(e.target.value))}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                      <label htmlFor="roi-ticket" className="text-slate-800 dark:text-slate-200">
                        Average service value
                      </label>
                      <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400 font-bold">
                        {formatInr(avgTicketInr)}
                      </span>
                    </div>
                    <input
                      id="roi-ticket"
                      type="range"
                      min={300}
                      max={5000}
                      step={100}
                      value={avgTicketInr}
                      onChange={(e) => setAvgTicketInr(Number(e.target.value))}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                      <label htmlFor="roi-noshow" className="text-slate-800 dark:text-slate-200">
                        Current no-show rate
                      </label>
                      <span className="font-mono tabular-nums text-indigo-700 dark:text-indigo-400 font-bold">
                        {noShowRatePct}%
                      </span>
                    </div>
                    <input
                      id="roi-noshow"
                      type="range"
                      min={5}
                      max={35}
                      step={1}
                      value={noShowRatePct}
                      onChange={(e) => setNoShowRatePct(Number(e.target.value))}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B1120] p-6 space-y-5">
                <div>
                  <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    Estimated monthly revenue recovered
                  </div>
                  <div className="font-mono tabular-nums text-3xl sm:text-4xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                    {formatInr(roiMetrics.recoveredRevenueInr)}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                    ~{roiMetrics.preventedNoShows} saved appointments every month
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Admin time saved</span>
                    </div>
                    <div className="font-mono tabular-nums text-lg font-bold text-slate-950 dark:text-white mt-1">
                      {roiMetrics.hoursSavedPerMonth} hrs / mo
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">Recommended tier</div>
                    <div className="font-display text-lg font-bold text-indigo-700 dark:text-indigo-400 mt-1">
                      {roiMetrics.recommendedTier}
                    </div>
                  </div>
                </div>

                <Button
                  className="w-full"
                  size="md"
                  onClick={() => navigate('/onboarding')}
                >
                  Launch {roiMetrics.recommendedTier} workspace
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </Card>

          {/* Comparison Table */}
          {plans.length > 0 && (
            <div className="mt-12 overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-[#111827]">
              <table className="w-full text-sm text-left">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-semibold text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-5">Plan Quota</th>
                    {plans.map((p) => (
                      <th key={p.id} className="py-3.5 px-5 text-right">
                        {p.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  <tr>
                    <td className="py-3.5 px-5 text-slate-700 dark:text-slate-300">Monthly bookings</td>
                    {plans.map((p) => (
                      <td key={p.id} className="py-3.5 px-5 text-right font-mono tabular-nums">
                        {p.maxBookingsPerMonth ? `${p.maxBookingsPerMonth} / mo` : 'Unlimited (fair-use)'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 text-slate-700 dark:text-slate-300">Active services</td>
                    {plans.map((p) => (
                      <td key={p.id} className="py-3.5 px-5 text-right font-mono tabular-nums">
                        {p.maxServices ?? 'Unlimited'}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="py-3.5 px-5 text-slate-700 dark:text-slate-300">Staff calendars</td>
                    {plans.map((p) => (
                      <td key={p.id} className="py-3.5 px-5 text-right font-mono tabular-nums">
                        {p.maxStaff ?? 'Unlimited'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Bottom Conversion Strip */}
        <section className="max-w-6xl mx-auto px-6 py-10">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-8 py-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                <ShieldCheck className="w-4 h-4" />
                <span>Ready in under 5 minutes</span>
              </div>
              <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white mt-2">
                Set up your business booking page today
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                Configure services, staff hours, and payment rules in our guided 5-step onboarding flow.
              </p>
            </div>
            <Button size="lg" onClick={() => navigate('/register')}>
              Get started free
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </section>

        {/* Bottom Optional Donation QR Section */}
        <motion.section
          id="donate"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{ duration: 0.5, ease: SMOOTH_EASE }}
          className="max-w-6xl mx-auto px-6 pt-4 pb-10"
        >
          <Card className="px-6 sm:px-8 py-8 flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="space-y-3 max-w-xl">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-400">
                <Coffee className="w-4 h-4" aria-hidden="true" />
                <span>Optional Support</span>
              </div>
              <h2 className="font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
                You can donate if you want
              </h2>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                Supporting BookEase is completely optional. If you find the platform useful and want to buy us a coffee, scan the QR code with your phone camera anytime.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const link = document.createElement('a');
                    link.href = '/assets/aistudio/qr-code_7ea973d1.png';
                    link.download = 'bookease-donate-qr.png';
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                  }}
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download QR code</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => navigate('/donate')}
                >
                  <span>Open Donate tab</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>

            <motion.div
              whileHover={{ y: -3, scale: 1.02 }}
              transition={{ duration: 0.25, ease: SMOOTH_EASE }}
              className="shrink-0 rounded-lg bg-slate-100 dark:bg-[#0B1120] border border-slate-300 dark:border-slate-700 p-3.5 flex flex-col items-center gap-2.5"
            >
              <div className="bg-white rounded-md border border-slate-300 p-3 shadow-xs">
                <img
                  src="/assets/aistudio/qr-code_7ea973d1.png"
                  alt="Buy Me a Coffee donation QR code"
                  className="w-40 h-40 sm:w-44 sm:h-44 object-contain block"
                />
              </div>
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Scan to Buy Me a Coffee
              </span>
            </motion.div>
          </Card>
        </motion.section>
      </main>

      <PublicFooter />
    </div>
  );
}
