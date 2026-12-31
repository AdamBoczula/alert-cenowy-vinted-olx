import { useId, useRef, type ReactNode, type RefObject } from 'react';
import { useDialogFocusTrap } from './useDialogFocusTrap';

export type ModalSize = 'md' | 'xl';

export interface ModalProps {
  title: string;
  description?: string;
  initialFocusRef: RefObject<HTMLElement | null>;
  isBusy?: boolean;
  onClose: () => void;
  closeButtonLabel?: string;
  size?: ModalSize;
  children: ReactNode;
}

const sizeClasses: Record<ModalSize, string> = {
  md: 'max-w-md',
  xl: 'max-w-xl max-h-[calc(100vh-2rem)] overflow-y-auto',
};

export function Modal({
  title,
  description,
  initialFocusRef,
  isBusy = false,
  onClose,
  closeButtonLabel,
  size = 'md',
  children,
}: ModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogFocusTrap({
    dialogRef,
    initialFocusRef,
    isBusy,
    onClose,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isBusy) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className={`w-full rounded-xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6 ${sizeClasses[size]}`}
      >
        {closeButtonLabel ? (
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-semibold text-slate-900">
                {title}
              </h2>
              {description && (
                <p id={descriptionId} className="mt-1 text-sm text-slate-600">
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              aria-label={closeButtonLabel}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <span aria-hidden="true" className="text-xl leading-none">
                ×
              </span>
            </button>
          </div>
        ) : (
          <>
            <h2 id={titleId} className="text-lg font-semibold text-slate-900">
              {title}
            </h2>
            {description && (
              <p
                id={descriptionId}
                className="mt-2 break-words text-sm text-slate-600"
              >
                {description}
              </p>
            )}
          </>
        )}

        {children}
      </div>
    </div>
  );
}
