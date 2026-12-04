import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId } from 'react';

export interface AppModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  maxWidthClass?: string;
  closeLabel?: string;
  onClose: () => void;
  children: ReactNode;
}

export function AppModal({
  open,
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-3xl',
  closeLabel = '关闭弹窗',
  onClose,
  children,
}: AppModalProps) {
  const titleId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={onClose}
    >
      <div
        className={`tactical-card flex max-h-[90vh] w-full ${maxWidthClass} flex-col overflow-hidden rounded-2xl shadow-2xl`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3.5 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            {icon && <div className="shrink-0">{icon}</div>}
            <div className="min-w-0">
              <h2
                id={titleId}
                className="truncate text-base font-bold text-[var(--text-primary)]"
              >
                {title}
              </h2>
              {subtitle && (
                <p className="truncate text-xs text-[var(--text-muted)]">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="shrink-0 rounded-lg p-1.5 text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>
  );
}
