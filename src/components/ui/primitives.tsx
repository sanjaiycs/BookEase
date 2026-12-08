import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/cn';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'lg';
}

export function Button({
  variant = 'primary',
  size = 'md',
  className,
  children,
  ...props
}: ButtonProps) {
  const variants = {
    primary: 'btn-3d btn-3d-primary',
    secondary: 'btn-3d btn-3d-secondary',
    outline: 'btn-3d btn-3d-outline',
    ghost: 'btn-3d btn-3d-ghost',
    danger: 'btn-3d btn-3d-danger',
  };

  const sizes = {
    sm: 'h-9 px-3.5 text-xs font-semibold rounded-[5px]',
    md: 'h-10 px-4 text-sm font-semibold rounded-[5px]',
    lg: 'h-11 px-6 text-sm font-semibold rounded-[5px]',
  };

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-50 disabled:pointer-events-none',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}

export function Input({
  className,
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        'w-full h-10 px-3.5 text-sm rounded-[5px] bg-white dark:bg-[#0D1424] text-slate-950 dark:text-slate-50 border border-slate-300 dark:border-slate-600 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-indigo-600 dark:focus:border-indigo-400 transition-colors disabled:opacity-60 disabled:bg-slate-100 dark:disabled:bg-slate-900',
        className
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        'w-full px-3.5 py-2.5 text-sm rounded-[5px] bg-white dark:bg-[#0D1424] text-slate-950 dark:text-slate-50 border border-slate-300 dark:border-slate-600 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-indigo-600 dark:focus:border-indigo-400 transition-colors',
        className
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        'w-full h-10 px-3 text-sm rounded-[5px] bg-white dark:bg-[#0D1424] text-slate-950 dark:text-slate-50 border border-slate-300 dark:border-slate-600 focus:border-indigo-600 dark:focus:border-indigo-400 transition-colors',
        className
      )}
      {...props}
    >
      {children}
    </select>
  );
}

export function Card({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'bg-white dark:bg-[#111827] border border-slate-300/90 dark:border-slate-700/90 rounded-lg shadow-[0_1px_2px_rgba(15,23,42,0.05)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.35)]',
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * High-contrast semantic text status indicator without pill enclosure clutter.
 */
export function StatusLabel({ status }: { status: string }) {
  const normalized = (status || '').toUpperCase();
  const styles: Record<string, { label: string; cls: string }> = {
    CONFIRMED: { label: 'Confirmed', cls: 'text-emerald-800 dark:text-emerald-300' },
    COMPLETED: { label: 'Completed', cls: 'text-indigo-800 dark:text-indigo-300' },
    PENDING: { label: 'Pending', cls: 'text-amber-800 dark:text-amber-300' },
    CANCELLED: { label: 'Cancelled', cls: 'text-rose-800 dark:text-rose-300' },
    NO_SHOW: { label: 'No-show', cls: 'text-slate-700 dark:text-slate-300' },
    ACTIVE: { label: 'Active', cls: 'text-emerald-800 dark:text-emerald-300' },
    TRIALING: { label: '14-Day Trial', cls: 'text-indigo-800 dark:text-indigo-300' },
    SUSPENDED: { label: 'Suspended', cls: 'text-amber-800 dark:text-amber-300' },
    DEACTIVATED: { label: 'Deactivated', cls: 'text-rose-800 dark:text-rose-300' },
    CAPTURED: { label: 'Paid', cls: 'text-emerald-800 dark:text-emerald-300' },
    PAID: { label: 'Paid', cls: 'text-emerald-800 dark:text-emerald-300' },
    PARTIAL: { label: 'Advance paid', cls: 'text-amber-800 dark:text-amber-300' },
    UNPAID: { label: 'Pay at venue', cls: 'text-slate-700 dark:text-slate-300' },
    REFUNDED: { label: 'Refunded', cls: 'text-slate-700 dark:text-slate-300' },
    FAILED: { label: 'Failed', cls: 'text-rose-800 dark:text-rose-300' },
    CREATED: { label: 'Pending payment', cls: 'text-amber-800 dark:text-amber-300' },
    SENT: { label: 'Sent', cls: 'text-emerald-800 dark:text-emerald-300' },
  };
  const info = styles[normalized] || { label: status, cls: 'text-slate-700 dark:text-slate-300' };
  return <span className={cn('text-xs font-semibold whitespace-nowrap', info.cls)}>{info.label}</span>;
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'w-full bg-white dark:bg-[#111827] border border-slate-300 dark:border-slate-700 rounded-lg shadow-2xl max-h-[90vh] flex flex-col overflow-hidden',
          maxWidth
        )}
      >
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-700">
          <div>
            <h2 className="text-base font-bold text-slate-950 dark:text-white">{title}</h2>
            {description && (
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{description}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="btn-3d btn-3d-ghost p-1.5 rounded-[5px] text-slate-600 dark:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function MediaImage({
  src,
  alt,
  fallbackTitle,
  className,
}: {
  src?: string | null;
  alt: string;
  fallbackTitle: string;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);

  if (!src || errored) {
    const initials = fallbackTitle
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('');
    return (
      <div
        className={cn(
          'flex items-center justify-center bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-display font-bold select-none',
          className
        )}
        aria-label={alt}
      >
        {initials || 'BE'}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={cn('object-cover', className)}
    />
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-12 px-6 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-lg bg-slate-50/70 dark:bg-slate-900/40">
      <h3 className="text-sm font-semibold text-slate-950 dark:text-white">{title}</h3>
      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-sm mx-auto">
        {description}
      </p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}
