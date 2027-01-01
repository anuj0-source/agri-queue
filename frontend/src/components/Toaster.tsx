import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import './toaster.css';

import { dismissToast, readToasts, subscribeToasts, type ToastItem } from './toastStore';

const ICONS = { success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info };

function ToastCard({ t }: { t: ToastItem }) {
  const [leaving, setLeaving] = useState(false);
  const [paused, setPaused] = useState(false);
  const remaining = useRef(t.duration);
  const started = useRef(0);

  useEffect(() => {
    if (paused || leaving) return;
    started.current = Date.now();
    const timer = window.setTimeout(() => setLeaving(true), remaining.current);
    return () => {
      window.clearTimeout(timer);
      remaining.current -= Date.now() - started.current;
    };
  }, [paused, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => dismissToast(t.id), 220);
    return () => window.clearTimeout(timer);
  }, [leaving, t.id]);

  const Icon = ICONS[t.kind];
  return (
    <div
      className="vs-toast" data-kind={t.kind} data-leaving={leaving || undefined}
      role={t.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
    >
      <span className="vs-toast-icon"><Icon size={18} strokeWidth={2.2} /></span>
      <div className="vs-toast-body">
        <strong>{t.title}</strong>
        <p>{t.message}</p>
      </div>
      <button className="vs-toast-close" aria-label="Dismiss notification" onClick={() => setLeaving(true)}>
        <X size={16} />
      </button>
      <span className="vs-toast-progress" style={{ animationDuration: `${t.duration}ms`, animationPlayState: paused ? 'paused' : 'running' }} />
    </div>
  );
}

export function Toaster() {
  const list = useSyncExternalStore(subscribeToasts, readToasts);
  return (
    <div className="vs-toaster" aria-live="polite">
      {list.map((t) => <ToastCard key={t.id} t={t} />)}
    </div>
  );
}
