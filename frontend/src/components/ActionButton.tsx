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

const VARIANT_CLASSES: Record<ActionButtonVariant,string> = {
  primary: 'solid', navy: 'solid', success: 'solid', secondary: 'line', outline: 'line',
  ghost: 'quiet', danger: 'danger', 'pill-rose': 'danger', 'pill-indigo': 'quiet',
  'pill-slate': 'line', 'pill-teal': 'quiet', 'pill-blue': 'quiet',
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
      className={`action action-${VARIANT_CLASSES[variant]} action-${size} ${className}`}
      {...rest}
    >
      {icon && <span className="inline-flex shrink-0 items-center">{icon}</span>}
      <span>{children}</span>
    </button>
  );
}
