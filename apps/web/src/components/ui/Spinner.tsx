export interface SpinnerProps {
  className?: string;
  label?: string;
}

export function Spinner({ className = 'h-4 w-4', label }: SpinnerProps) {
  return (
    <span
      className={`inline-block animate-spin rounded-full border-2 border-current border-t-transparent ${className}`}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'status' : undefined}
    />
  );
}
