import React, { useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import { PublicNavbar } from '../components/PublicNavbar';
import { Button, Card, Input } from '../components/ui/primitives';
import { Link, useRouter } from '../lib/router';
import { useAuth } from '../lib/auth-context';

const DEMO_ACCOUNTS = [
  {
    label: 'Urban Salon Owner',
    role: 'Business Admin',
    email: 'owner@urbansalon.in',
    route: '/dashboard',
  },
  {
    label: 'Meridian Clinic Owner',
    role: 'Business Admin',
    email: 'dr.arjun@meridianclinic.in',
    route: '/dashboard',
  },
  {
    label: 'Platform Super Admin',
    role: 'Super Admin',
    email: 'admin@bookease.app',
    route: '/admin',
  },
  {
    label: 'Customer Priya',
    role: 'Customer',
    email: 'priya.sharma@example.com',
    route: '/customer',
  },
];

export function LoginPage() {
  const { navigate } = useRouter();
  const { loginWithEmail, loginWithGoogle } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const routeForRole = (role: string) => {
    if (role === 'SUPER_ADMIN') return '/admin';
    if (role === 'BUSINESS_ADMIN') return '/dashboard';
    return '/customer';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Please enter both your email address and password.');
      return;
    }
    setBusy(true);
    try {
      const user = await loginWithEmail(email, password);
      navigate(routeForRole(user.role));
    } catch (err: any) {
      setError(err?.message || 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDemoFill = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('BookEase@2026');
    setError('');
  };

  const handleGoogle = async () => {
    setError('');
    setBusy(true);
    try {
      const user = await loginWithGoogle();
      navigate(routeForRole(user.role));
    } catch (err: any) {
      setError(err?.message || 'Google Sign-In was cancelled or failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F9] dark:bg-[#060A13]">
      <PublicNavbar />
      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              Sign in to BookEase
            </h1>
            <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
              Access your business dashboard, customer bookings, or platform admin console.
            </p>
          </div>

          <Card className="p-6 space-y-5">
            <Button
              type="button"
              variant="outline"
              className="w-full"
              onClick={handleGoogle}
              disabled={busy}
            >
              Continue with Google
            </Button>

            <div className="relative flex items-center">
              <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
              <span className="px-3 text-xs text-slate-400">or with email</span>
              <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Email address
                </label>
                <Input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@business.com"
                  autoComplete="email"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="login-password"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Password
                  </label>
                  <Link
                    to="/forgot-password"
                    className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="login-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />
              </div>

              {error && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}

              <Button type="submit" className="w-full" disabled={busy}>
                {busy ? 'Signing in...' : 'Sign in'}
              </Button>
            </form>

            {/* Demo Workspace Credentials */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-700">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2.5">
                Quick-fill seeded demo account (password: <span className="font-mono font-bold">BookEase@2026</span>)
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    onClick={() => handleDemoFill(acct.email)}
                    className="btn-3d btn-3d-outline text-left px-3 py-2.5 rounded-[5px]"
                  >
                    <div className="text-xs font-bold text-slate-950 dark:text-white truncate">
                      {acct.label}
                    </div>
                    <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300">{acct.role}</div>
                  </button>
                ))}
              </div>
            </div>
          </Card>

          <p className="text-center text-sm text-slate-600 dark:text-slate-400">
            New to BookEase?{' '}
            <Link
              to="/register"
              className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Create an account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export function RegisterPage() {
  const { navigate } = useRouter();
  const { registerWithEmail, loginWithGoogle } = useAuth();
  const [role, setRole] = useState<'BUSINESS_ADMIN' | 'CUSTOMER'>('BUSINESS_ADMIN');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    setBusy(true);
    try {
      await registerWithEmail({ name, email, password, phone, role });
      navigate(role === 'BUSINESS_ADMIN' ? '/onboarding' : '/customer');
    } catch (err: any) {
      setError(err?.message || 'Registration failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F9] dark:bg-[#060A13]">
      <PublicNavbar />
      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-950 dark:text-white">
              Create your BookEase account
            </h1>
            <p className="text-sm text-slate-700 dark:text-slate-300 mt-1">
              Set up a service business workspace or manage your personal appointments.
            </p>
          </div>

          <Card className="p-6 space-y-5">
            {/* Account Type Segmented Selector */}
            <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-200/80 dark:bg-slate-800 rounded-[6px]">
              <button
                type="button"
                onClick={() => setRole('BUSINESS_ADMIN')}
                className={`btn-3d py-2 text-xs font-bold rounded-[5px] ${
                  role === 'BUSINESS_ADMIN'
                    ? 'btn-3d-primary'
                    : 'btn-3d-ghost text-slate-700 dark:text-slate-300'
                }`}
              >
                Business Owner
              </button>
              <button
                type="button"
                onClick={() => setRole('CUSTOMER')}
                className={`btn-3d py-2 text-xs font-bold rounded-[5px] ${
                  role === 'CUSTOMER'
                    ? 'btn-3d-primary'
                    : 'btn-3d-ghost text-slate-700 dark:text-slate-300'
                }`}
              >
                Customer
              </button>
            </div>

            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={busy}
              onClick={async () => {
                setError('');
                setBusy(true);
                try {
                  await loginWithGoogle();
                  navigate(role === 'BUSINESS_ADMIN' ? '/onboarding' : '/customer');
                } catch (err: any) {
                  setError(err?.message || 'Google Sign-In failed');
                } finally {
                  setBusy(false);
                }
              }}
            >
              Continue with Google
            </Button>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Full name
                </label>
                <Input
                  id="reg-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Riya Kapoor"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Work or personal email
                </label>
                <Input
                  id="reg-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="riya@studio.in"
                />
              </div>

              <div>
                <label htmlFor="reg-phone" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Phone number
                </label>
                <Input
                  id="reg-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                />
              </div>

              <div>
                <label htmlFor="reg-password" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Password (min 8 characters)
                </label>
                <Input
                  id="reg-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create a strong password"
                />
              </div>

              {error && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}

              <Button type="submit" className="w-full" disabled={busy}>
                {busy
                  ? 'Creating account...'
                  : role === 'BUSINESS_ADMIN'
                    ? 'Continue to Business Setup'
                    : 'Create Customer Account'}
              </Button>
            </form>
          </Card>

          <p className="text-center text-sm text-slate-600 dark:text-slate-400">
            Already have an account?{' '}
            <Link to="/login" className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { navigate } = useRouter();
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setMessage(data.message);
      if (data.sandboxResetCode) {
        setToken(data.sandboxResetCode);
      }
      setStep('reset');
    } catch (err: any) {
      setError(err?.message || 'Could not send reset code.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reset failed');
      setStep('done');
    } catch (err: any) {
      setError(err?.message || 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F5F9] dark:bg-[#060A13]">
      <PublicNavbar />
      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md space-y-6">
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to sign in
          </Link>

          <Card className="p-6 space-y-4">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
              <KeyRound className="w-4 h-4" />
            </div>

            {step === 'request' && (
              <form onSubmit={handleRequest} className="space-y-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Reset your password
                  </h1>
                  <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
                    Enter the email associated with your account to generate a reset token.
                  </p>
                </div>
                <div>
                  <label htmlFor="fp-email" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email address
                  </label>
                  <Input
                    id="fp-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@urbansalon.in"
                  />
                </div>
                {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? 'Issuing reset token...' : 'Send reset instructions'}
                </Button>
              </form>
            )}

            {step === 'reset' && (
              <form onSubmit={handleReset} className="space-y-4">
                <div>
                  <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                    Choose a new password
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{message}</p>
                </div>
                <div>
                  <label htmlFor="fp-token" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Reset token
                  </label>
                  <Input
                    id="fp-token"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Paste reset token"
                  />
                </div>
                <div>
                  <label htmlFor="fp-pass" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    New password
                  </label>
                  <Input
                    id="fp-pass"
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="At least 8 characters"
                  />
                </div>
                {error && <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>}
                <Button type="submit" className="w-full" disabled={busy}>
                  {busy ? 'Updating...' : 'Update password'}
                </Button>
              </form>
            )}

            {step === 'done' && (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Password updated successfully</span>
                </div>
                <Button className="w-full" onClick={() => navigate('/login')}>
                  Return to sign in
                </Button>
              </div>
            )}
          </Card>
        </div>
      </main>
    </div>
  );
}
