import React, { useState } from 'react';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { Link, useRouter } from '../lib/router';
import { useAuth } from '../lib/auth-context';
import { useTheme } from '../lib/theme-context';

export function PublicNavbar() {
  const { pathname, navigate } = useRouter();
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const ctaTarget = user
    ? user.role === 'SUPER_ADMIN'
      ? '/admin'
      : user.role === 'BUSINESS_ADMIN'
        ? '/dashboard'
        : '/customer'
    : '/register';

  const ctaLabel = user ? 'Open Dashboard' : 'Start Free Trial';

  const handleMobileNav = (to: string) => {
    setMobileOpen(false);
    navigate(to);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 dark:bg-[#0B1120]/95 backdrop-blur-md border-b border-slate-300/90 dark:border-slate-700/90">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line brand wordmark */}
        <Link
          to="/"
          className="font-display text-lg font-extrabold tracking-tight text-slate-950 dark:text-white whitespace-nowrap shrink-0"
        >
          BookEase
        </Link>

        {/* Zone 2: 4 concise single-line nav links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-semibold text-slate-700 dark:text-slate-200"
        >
          <Link
            to="/features"
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-indigo-700 dark:hover:text-indigo-300 ${
              pathname === '/features' ? 'text-indigo-700 dark:text-indigo-400' : ''
            }`}
          >
            Features
          </Link>
          <Link
            to="/pricing"
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-indigo-700 dark:hover:text-indigo-300 ${
              pathname === '/pricing' ? 'text-indigo-700 dark:text-indigo-400' : ''
            }`}
          >
            Pricing
          </Link>
          <Link
            to="/book/urban-salon"
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-indigo-700 dark:hover:text-indigo-300 ${
              pathname.startsWith('/book/') ? 'text-indigo-700 dark:text-indigo-400' : ''
            }`}
          >
            Live Demo
          </Link>
          <Link
            to="/donate"
            className={`whitespace-nowrap shrink-0 transition-colors hover:text-indigo-700 dark:hover:text-indigo-300 ${
              pathname === '/donate' ? 'text-indigo-700 dark:text-indigo-400' : ''
            }`}
          >
            Donate
          </Link>
          {!user ? (
            <Link
              to="/login"
              className={`whitespace-nowrap shrink-0 transition-colors hover:text-indigo-700 dark:hover:text-indigo-300 ${
                pathname === '/login' ? 'text-indigo-700 dark:text-indigo-400' : ''
              }`}
            >
              Sign in
            </Link>
          ) : (
            <Link
              to="/onboarding"
              className="whitespace-nowrap shrink-0 transition-colors hover:text-indigo-700 dark:hover:text-indigo-300"
            >
              Add Business
            </Link>
          )}
        </nav>

        {/* Zone 3: Single primary action (+ mobile menu toggle on small screens) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => navigate(ctaTarget)}
            className="btn-3d btn-3d-primary h-9 px-4 text-xs font-semibold rounded-[5px] whitespace-nowrap shrink-0"
          >
            {ctaLabel}
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="btn-3d btn-3d-outline md:hidden h-9 w-9 inline-flex items-center justify-center rounded-[5px]"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B1120] px-4 py-3 space-y-1.5"
        >
          {[
            { label: 'Features', to: '/features' },
            { label: 'Pricing', to: '/pricing' },
            { label: 'Live Demo', to: '/book/urban-salon' },
            { label: 'Donate', to: '/donate' },
            user ? { label: 'Add Business', to: '/onboarding' } : { label: 'Sign in', to: '/login' },
          ].map((item) => (
            <button
              key={item.to}
              type="button"
              onClick={() => handleMobileNav(item.to)}
              className={`btn-3d w-full text-left px-3 py-2.5 rounded-[5px] text-sm font-semibold ${
                pathname === item.to
                  ? 'btn-3d-primary'
                  : 'btn-3d-ghost'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      )}
    </header>
  );
}

export function PublicFooter() {
  const { theme, toggleTheme } = useTheme();
  return (
    <footer className="border-t border-slate-300 dark:border-slate-800 bg-white dark:bg-[#0B1120] mt-20">
      <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8">
        <div className="md:col-span-2">
          <Link
            to="/"
            className="font-display text-base font-extrabold tracking-tight text-slate-950 dark:text-white"
          >
            BookEase
          </Link>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-2 max-w-sm leading-relaxed">
            Multi-tenant appointment scheduling, staff availability management, and Razorpay checkout built for clinics, salons, gyms, and consultants.
          </p>
        </div>
        <div>
          <h3 className="text-xs font-bold text-slate-950 dark:text-white">Product</h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <li><Link to="/features" className="hover:text-indigo-700 dark:hover:text-indigo-300">Features</Link></li>
            <li><Link to="/pricing" className="hover:text-indigo-700 dark:hover:text-indigo-300">Pricing</Link></li>
            <li><Link to="/book/urban-salon" className="hover:text-indigo-700 dark:hover:text-indigo-300">Urban Salon Demo</Link></li>
            <li><Link to="/book/meridian-clinic" className="hover:text-indigo-700 dark:hover:text-indigo-300">Meridian Clinic Demo</Link></li>
            <li><Link to="/book/apex-studio" className="hover:text-indigo-700 dark:hover:text-indigo-300">Apex Studio Demo</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-xs font-bold text-slate-950 dark:text-white">Access</h3>
          <ul className="mt-3 space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <li><Link to="/login" className="hover:text-indigo-700 dark:hover:text-indigo-300">Sign in</Link></li>
            <li><Link to="/register" className="hover:text-indigo-700 dark:hover:text-indigo-300">Create account</Link></li>
            <li><Link to="/onboarding" className="hover:text-indigo-700 dark:hover:text-indigo-300">Register a business</Link></li>
            <li><Link to="/donate" className="hover:text-indigo-700 dark:hover:text-indigo-300">Donate</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-600 dark:text-slate-300">
          <span>© 2026 BookEase Technologies. All rights reserved.</span>
          <button
            type="button"
            onClick={toggleTheme}
            className="btn-3d btn-3d-outline inline-flex items-center gap-1.5 h-8 px-3 text-xs font-semibold rounded-[5px]"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</span>
          </button>
        </div>
      </div>
    </footer>
  );
}
