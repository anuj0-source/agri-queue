import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw, Sparkles, X } from 'lucide-react';
import { ActionButton } from './ActionButton';
import { FormIllustration, type FormScene } from './FormIllustration';
import './form-modal.css';

interface FormModalProps {
  scene: FormScene;
  open: boolean;
  onClose: () => void;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
  title: string;
  subtitle?: string;
  eyebrow?: string;
  icon?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  submitLabel: string;
  submitIcon?: ReactNode;
  submitting?: boolean;
  isDirty?: boolean;
  onReset?: () => void;
  children: ReactNode;
}

const FOCUSABLE_SELECTOR =
  'input:not([disabled]):not([type="hidden"]), .choice-trigger:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function FormModal({
  scene,
  open,
  onClose,
  onSubmit,
  title,
  subtitle,
  eyebrow,
  icon,
  size = 'lg',
  submitLabel,
  submitIcon,
  submitting = false,
  isDirty = false,
  onReset,
  children,
}: FormModalProps) {
  const id = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;

    // Focus the first form field inside the modal body so keyboard entry is immediate.
    const raf = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const firstField = panel.querySelector<HTMLElement>(
        '.vs-modal-body input:not([disabled]):not([type="hidden"]), .vs-modal-body .choice-trigger:not([disabled]), .vs-modal-body textarea:not([disabled])'
      );
      (firstField ?? panel).focus();
    });

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'Tab' && panelRef.current) {
        const nodes = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (nodes.length === 0) return;
        const first = nodes[0];
        const last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div
      className="vs-modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        data-scene={scene}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={subtitle ? `${id}-subtitle` : undefined}
        tabIndex={-1}
        className={`vs-modal vs-modal-${size}`}
      >
        <header className="vs-modal-header">
          <div className="vs-modal-heading">
            {icon && <span className="vs-modal-icon" aria-hidden="true">{icon}</span>}
            <div className="vs-modal-titles">
              {eyebrow && (
                <div className="vs-modal-eyebrow">
                  <span>{eyebrow}</span>
                  {isDirty && (
                    <em className="vs-draft-pill" title="Draft saved in this browser until you submit or close the form">
                      <Sparkles size={11} /> Draft saved
                    </em>
                  )}
                </div>
              )}
              <div className="vs-modal-title-row">
                <h2 id={`${id}-title`}>{title}</h2>
                {!eyebrow && isDirty && (
                  <em className="vs-draft-pill" title="Draft saved in this browser until you submit or close the form">
                    <Sparkles size={11} /> Draft saved
                  </em>
                )}
              </div>
              {subtitle && <p id={`${id}-subtitle`}>{subtitle}</p>}
            </div>
          </div>
          <FormIllustration scene={scene}/>
          <button
            type="button"
            className="vs-modal-close"
            aria-label="Close modal"
            title="Close (Esc)"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <form onSubmit={onSubmit} className="vs-modal-form">
          <div className="vs-modal-body">{children}</div>

          <footer className="vs-modal-footer">
            {onReset && isDirty ? (
              <button
                type="button"
                className="vs-modal-reset"
                onClick={onReset}
              >
                <RotateCcw size={13} />
                <span>Clear draft</span>
              </button>
            ) : (
              <span className="vs-modal-hint">Draft clears when you close this form</span>
            )}
            <div className="vs-modal-actions">
              <ActionButton variant="outline" size="md" onClick={onClose}>
                Cancel
              </ActionButton>
              <ActionButton
                type="submit"
                variant="primary"
                size="md"
                disabled={submitting}
                icon={submitIcon}
              >
                {submitLabel}
              </ActionButton>
            </div>
          </footer>
        </form>
      </div>
    </div>,
    document.body
  );
}

export function FormSection({
  title,
  description,
  columns = 3,
  children,
}: {
  title?: string;
  description?: string;
  columns?: 1 | 2 | 3;
  children: ReactNode;
}) {
  return (
    <fieldset className="vs-form-section">
      {title && (
        <div className="vs-form-section-head">
          <legend>{title}</legend>
          {description && <p>{description}</p>}
        </div>
      )}
      <div className={`vs-form-grid vs-form-cols-${columns}`}>{children}</div>
    </fieldset>
  );
}
