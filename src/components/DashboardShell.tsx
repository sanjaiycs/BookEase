import React, { useState } from 'react';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { Link, useRouter } from '../lib/router';
import { useAuth } from '../lib/auth-context';
import { useTheme } from '../lib/theme-context';

export interface NavItem {
  label: string;
  path: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function DashboardShell({
  portalTitle,
  subtitle,
  navItems,
  headerActions,
  children,
}: {
  portalTitle: string;
  subtitle?: string;
  navItems: NavItem[];
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { pathname, navigate } = useRouter();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeItem =
    navItems.find((item) => item.path === pathname) ||
    navItems.find((item) => item.path !== '/' && pathname.startsWith(item.path)) ||
    navItems[0];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-300/80 dark:border-slate-800">
        <Link
          to="/"
          className="font-display text-base font-extrabold tracking-tight text-slate-950 dark:text-white"
        >
          BookEase
        </Link>
        <button
          type="button"
          className="btn-3d btn-3d-ghost lg:hidden p-1.5 rounded-[5px]"
          aria-label="Close navigation menu"
          onClick={() => setMobileOpen(false)}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
        <div className="text-xs font-bold text-slate-950 dark:text-white truncate">
          {portalTitle}
        </div>
        {subtitle && (
          <div className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate mt-0.5">
            {subtitle}
          </div>
        )}
      </div>

      <nav aria-label="Dashboard navigation" className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center gap-2.5 px-3 py-2 text-sm font-semibold rounded-[5px] transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-[0_2px_0_#312E81]'
                  : 'text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/80'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-300/80 dark:border-slate-800 space-y-2.5">
        <div className="px-2 py-1">
          <div className="text-xs font-bold text-slate-950 dark:text-white truncate">
            {user?.name}
          </div>
          <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
            {user?.email}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="btn-3d btn-3d-outline flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-[5px]"
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            aria-label="Sign out"
            className="btn-3d btn-3d-outline flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 text-xs font-semibold rounded-[5px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F1F5F9] dark:bg-[#060A13] text-slate-950 dark:text-slate-50">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 bg-white dark:bg-[#0F172A] border-r border-slate-300/90 dark:border-slate-800 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-white dark:bg-[#0F172A] h-full border-r border-slate-300 dark:border-slate-800 shadow-2xl">
            {sidebarContent}
          </div>
          <button
            type="button"
            aria-label="Close sidebar overlay"
            className="flex-1 bg-slate-950/60"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-b border-slate-300/90 dark:border-slate-800 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              className="btn-3d btn-3d-outline lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-[5px]"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-600 dark:text-slate-300 hidden sm:inline truncate font-medium">
                {portalTitle}
              </span>
              <span className="text-slate-400 dark:text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display font-bold text-slate-950 dark:text-white truncate">
                {activeItem?.label || 'Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">{headerActions}</div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
