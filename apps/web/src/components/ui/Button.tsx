import type { ButtonHTMLAttributes, Ref } from 'react';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  isLoading?: boolean;
  fullWidth?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

const variantClasses: Record<ButtonVariant, string> = {
  primary:
    'bg-blue-600 text-white hover:bg-blue-700 disabled:bg-blue-400 border border-transparent shadow-xs',
  secondary:
    'bg-white text-slate-900 border border-slate-300 hover:bg-slate-50 disabled:bg-slate-100 disabled:text-slate-500 shadow-xs',
  danger:
    'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-400 border border-transparent shadow-xs',
  ghost:
    'bg-transparent text-slate-700 border border-transparent hover:bg-slate-100 disabled:text-slate-400',
};

export function Button({
  variant = 'primary',
  isLoading = false,
  fullWidth = false,
  disabled,
  className = '',
  type = 'button',
  ref,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || isLoading);

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading || undefined}
      className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed ${variantClasses[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {isLoading && <Spinner className="h-4 w-4 shrink-0" />}
      <span>{children}</span>
    </button>
  );
}
