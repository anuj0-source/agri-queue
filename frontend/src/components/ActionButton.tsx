import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ActionButtonVariant =
  | 'primary'
  | 'navy'
  | 'secondary'
  | 'outline'
  | 'success'
  | 'danger'
  | 'ghost'
  | 'pill-blue'
  | 'pill-indigo'
  | 'pill-slate'
  | 'pill-teal'
  | 'pill-rose';

export type ActionButtonSize = 'xs' | 'sm' | 'md';

const VARIANT_CLASSES: Record<ActionButtonVariant, string> = {
  primary:
    'bg-gradient-to-r from-[#1D4ED8] to-[#2563EB] hover:from-[#1E40AF] hover:to-[#1D4ED8] text-white border border-blue-700/20 shadow-[0_2px_8px_-2px_rgba(29,78,216,0.45),inset_0_1px_0_rgba(255,255,255,0.2)] hover:shadow-[0_4px_12px_-2px_rgba(29,78,216,0.5)]',
  navy:
    'bg-gradient-to-r from-[#0B2A6B] to-[#1D4ED8] hover:from-[#092052] hover:to-[#1E40AF] text-white border border-[#0B2A6B]/30 shadow-[0_2px_10px_-2px_rgba(11,42,107,0.4),inset_0_1px_0_rgba(255,255,255,0.18)] hover:shadow-[0_4px_14px_-2px_rgba(11,42,107,0.48)]',
  secondary:
    'bg-[#F4F8FF] hover:bg-blue-50 text-[#0B2A6B] border border-[#DCE6F5] hover:border-blue-300 shadow-[0_1px_2px_rgba(11,42,107,0.05)]',
  outline:
    'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 shadow-[0_1px_2px_rgba(15,23,42,0.04)]',
  success:
    'bg-gradient-to-r from-teal-700 to-emerald-600 hover:from-teal-800 hover:to-emerald-700 text-white border border-teal-800/20 shadow-[0_2px_8px_-2px_rgba(13,148,136,0.4),inset_0_1px_0_rgba(255,255,255,0.2)]',
  danger:
    'bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 text-white border border-rose-800/20 shadow-[0_2px_8px_-2px_rgba(225,29,72,0.38),inset_0_1px_0_rgba(255,255,255,0.2)]',
  ghost:
    'bg-transparent hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-transparent',
  'pill-blue':
    'bg-blue-50/90 text-blue-700 border border-blue-200/90 shadow-[0_1px_2px_rgba(29,78,216,0.06)] hover:bg-blue-600 hover:text-white hover:border-blue-600 hover:shadow-[0_2px_6px_rgba(29,78,216,0.22)]',
  'pill-indigo':
    'bg-indigo-50/90 text-indigo-700 border border-indigo-200/90 shadow-[0_1px_2px_rgba(67,56,202,0.06)] hover:bg-indigo-600 hover:text-white hover:border-indigo-600 hover:shadow-[0_2px_6px_rgba(67,56,202,0.22)]',
  'pill-slate':
    'bg-slate-50 text-slate-700 border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.04)] hover:bg-slate-800 hover:text-white hover:border-slate-800 hover:shadow-[0_2px_6px_rgba(15,23,42,0.16)]',
  'pill-teal':
    'bg-emerald-50/90 text-emerald-700 border border-emerald-200/90 shadow-[0_1px_2px_rgba(5,150,105,0.06)] hover:bg-emerald-600 hover:text-white hover:border-emerald-600 hover:shadow-[0_2px_6px_rgba(5,150,105,0.22)]',
  'pill-rose':
    'bg-rose-50/90 text-rose-700 border border-rose-200/90 shadow-[0_1px_2px_rgba(225,29,72,0.06)] hover:bg-rose-600 hover:text-white hover:border-rose-600 hover:shadow-[0_2px_6px_rgba(225,29,72,0.22)]',
};

const SIZE_CLASSES: Record<ActionButtonSize, string> = {
  xs: 'h-7 px-2.5 text-[11px] rounded-lg gap-1.5',
  sm: 'h-8 px-3.5 text-xs rounded-xl gap-1.5',
  md: 'h-9 px-4 text-xs rounded-xl gap-2',
};

interface ActionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ActionButtonVariant;
  size?: ActionButtonSize;
  icon?: ReactNode;
  children: ReactNode;
}

/** Standardized interactive button with consistent elevation, borders, and micro-interactions. */
export function ActionButton({
  variant = 'primary',
  size = 'md',
  icon,
  type = 'button',
  className = '',
  children,
  ...rest
}: ActionButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center font-semibold whitespace-nowrap transition-all duration-150 cursor-pointer active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none select-none ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...rest}
    >
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span>{children}</span>
    </button>
  );
}
