import {createContext, useEffect} from 'react';

export const ToastHost = createContext<(node: HTMLDivElement | null) => void>(() => {});

export type ToastKind = 'success' | 'error' | 'warning' | 'info';
export interface ToastItem { id: number; kind: ToastKind; title: string; artwork?: 'mail'; message: string; duration: number }

type Options = { title?: string; duration?: number; artwork?: 'mail' };
let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const TITLES: Record<ToastKind, string> = { success: 'Success', error: 'Something went wrong', warning: 'Attention needed', info: 'Notice' };

export function dismissToast(id: number) {
  items = items.filter((t) => t.id !== id);
  emit();
}

export function toast(message: string, kind: ToastKind = 'info', opts: Options = {}) {
  if (!message) return;
  // Collapse identical toasts already on screen.
  items = items.filter((t) => !(t.message === message && t.kind === kind));
  const id = ++seq;
  const duration = opts.duration ?? (kind === 'error' ? 7000 : kind === 'warning' ? 6500 : 4500);
  items = [...items, { id, kind, message, artwork: opts.artwork, title: opts.title ?? TITLES[kind], duration }].slice(-5);
  emit();
  return id;
}
toast.success = (m: string, o?: Options) => toast(m, 'success', o);
toast.error = (m: string, o?: Options) => toast(m, 'error', o);
toast.warning = (m: string, o?: Options) => toast(m, 'warning', o);
toast.info = (m: string, o?: Options) => toast(m, 'info', o);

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
