/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { AuthProvider } from './lib/auth-context';
import { RouterProvider, useRouter } from './lib/router';
import { ThemeProvider } from './lib/theme-context';
import { LandingPage } from './pages/LandingPage';
import { ForgotPasswordPage, LoginPage, RegisterPage } from './pages/AuthPages';
import { OnboardingPage } from './pages/OnboardingPage';
import { BookingConfirmationPage, PublicBookingPage } from './pages/PublicBookingPage';
import { BusinessDashboard } from './pages/business/BusinessDashboard';
import { SuperAdminDashboard } from './pages/SuperAdminDashboard';
import { CustomerDashboard } from './pages/CustomerDashboard';
import { DonatePage } from './pages/DonatePage';

function AppRoutes() {
  const { pathname } = useRouter();

  if (pathname === '/' || pathname === '') {
    return <LandingPage />;
  }
  if (pathname === '/features') {
    return <LandingPage initialSection="features" />;
  }
  if (pathname === '/pricing') {
    return <LandingPage initialSection="pricing" />;
  }
  if (pathname === '/donate') {
    return <DonatePage />;
  }
  if (pathname === '/login') {
    return <LoginPage />;
  }
  if (pathname === '/register') {
    return <RegisterPage />;
  }
  if (pathname === '/forgot-password') {
    return <ForgotPasswordPage />;
  }
  if (pathname === '/onboarding') {
    return <OnboardingPage />;
  }

  // Booking Confirmation: /book/:slug/confirmation/:ref
  const confirmMatch = /^\/book\/([^/]+)\/confirmation\/([^/]+)\/?$/.exec(pathname);
  if (confirmMatch) {
    return (
      <BookingConfirmationPage
        slug={decodeURIComponent(confirmMatch[1])}
        referenceCode={decodeURIComponent(confirmMatch[2])}
      />
    );
  }

  // Public Business Booking Page: /book/:slug
  const bookMatch = /^\/book\/([^/]+)\/?$/.exec(pathname);
  if (bookMatch) {
    return <PublicBookingPage slug={decodeURIComponent(bookMatch[1])} />;
  }

  // Business Admin Dashboard (/dashboard and all sub-routes)
  if (pathname === '/dashboard' || pathname.startsWith('/dashboard/')) {
    return <BusinessDashboard />;
  }

  // Super Admin Console (/admin and all sub-routes)
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    return <SuperAdminDashboard />;
  }

  // Customer Portal (/customer and all sub-routes)
  if (pathname === '/customer' || pathname.startsWith('/customer/')) {
    return <CustomerDashboard />;
  }

  return <LandingPage />;
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <RouterProvider>
          <AppRoutes />
        </RouterProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
