import {useEffect} from 'react';

export type ToastKind = 'success' | 'error' | 'warning' | 'info';
export interface ToastItem { id: number; kind: ToastKind; title: string; message: string; duration: number }

let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const TITLES: Record<ToastKind, string> = { success: 'Success', error: 'Something went wrong', warning: 'Attention needed', info: 'Notice' };

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

export function toast(message: string, kind: ToastKind = 'info', opts: { title?: string; duration?: number } = {}) {
  if (!message) return;
  // Collapse identical toasts already on screen.
  items = items.filter((t) => !(t.message === message && t.kind === kind));
  const id = ++seq;
  const duration = opts.duration ?? (kind === 'error' ? 7000 : kind === 'warning' ? 6500 : 4500);
  items = [...items, { id, kind, message, title: opts.title ?? TITLES[kind], duration }].slice(-5);
  emit();
  return id;
}
toast.success = (m: string, o?: { title?: string; duration?: number }) => toast(m, 'success', o);
toast.error = (m: string, o?: { title?: string; duration?: number }) => toast(m, 'error', o);
toast.warning = (m: string, o?: { title?: string; duration?: number }) => toast(m, 'warning', o);
toast.info = (m: string, o?: { title?: string; duration?: number }) => toast(m, 'info', o);

const WARN = /warning|flag|review|mismatch|excess|waiting|not queued|no activation/i;

/** Forwards a component's message state to a toast, then clears the state. */
export function useToastBridge(value: string | null | undefined, clear: (v: null) => void, kind: 'error' | 'success') {
  useEffect(() => {
    if (!value) return;
    toast(value, kind === 'success' && WARN.test(value) ? 'warning' : kind);
    clear(null);
  }, [value, clear, kind]);
}

export const readToasts = () => items;
export function subscribeToasts(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
