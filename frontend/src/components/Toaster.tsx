import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { X } from 'lucide-react';
import './toaster.css';

import { dismissToast, readToasts, subscribeToasts, type ToastItem } from './toastStore';

function ToastArt({item}: {item: ToastItem}) {
  return <svg className="vs-toast-art" viewBox="0 0 64 64" aria-hidden="true"
    fill="none" stroke="#16453d" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <ellipse cx="32" cy="55" rx="25" ry="3" fill="currentColor" opacity=".16" stroke="none"/>
    {item.artwork==='mail' ? <>
      <path fill="#f8bf65" d="M6 25 32 7l26 18v27H6Z"/>
      <rect x="13" y="9" width="38" height="36" rx="4" fill="#fffdf3"/>
      <path d="m23 22 6 6 12-13" stroke="#188268" strokeWidth="4"/>
      <path fill="#ffcf78" d="M6 25v25q0 3 4 3h44q4 0 4-3V25L32 41Z"/>
      <path d="m8 51 18-14m12 0 18 14"/>
    </> : item.kind==='success' ? <>
      <path fill="#ffbf61" d="m20 36-8 21 12-4 5 7 6-19 8 18 4-8 10 3-12-22Z"/>
      <circle cx="32" cy="26" r="21" fill="#67c6a6"/>
      <circle cx="32" cy="26" r="15" fill="#fffbea"/>
      <path d="m24 26 6 6 11-13" strokeWidth="3.5"/>
    </> : item.kind==='info' ? <>
      <path fill="#91cce1" d="M6 29c0-28 52-28 52 0q0 22-28 21L15 58l2-11Q6 42 6 29Z"/>
      <path d="M29 27h4v12m-5 0h10M33 19v1" strokeWidth="4"/>
    </> : <>
      {item.kind==='warning'
        ? <path fill="#ffca67" d="M27 11q5-9 10 0l22 37q3 6-4 6H9q-7 0-4-6Z"/>
        : <path fill="#fa9079" d="M21 6h22l15 15v21L43 56H21L6 42V21Z"/>}
      <path d={item.kind==='warning'?'M32 23v12m0 9v1':'M23 22l18 18m0-18L23 40'} strokeWidth="5"/>
    </>}
  </svg>;
}

function ToastCard({ t }: { t: ToastItem }) {
  const [leaving, setLeaving] = useState(false);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const paused = hover || focus;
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


  return (
    <div
      className="vs-toast" data-kind={t.kind} data-leaving={leaving || undefined}
      role={t.kind === 'error' ? 'alert' : 'status'}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)}
    >
      <ToastArt item={t}/>
      <div className="vs-toast-body">
        <strong>{t.title}</strong>
        <p>{t.message}</p>
      </div>
      <button type="button" className="vs-toast-close" aria-label="Dismiss notification" onClick={() => setLeaving(true)}>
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
