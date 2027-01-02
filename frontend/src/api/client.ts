import type { ApiEnvelope } from '../types/api';

// Remove the old browser-readable JWT when upgrading an existing tab.
sessionStorage.removeItem('vidya_setu_token');

let proof: string | null = null;
const sessions = typeof BroadcastChannel === 'function' ? new BroadcastChannel('vidya-setu-session') : null;
if (sessions) sessions.onmessage = () => window.location.reload();

export function sessionProof() {
  return proof;
}

export function expireSession(previous: string | null) {
  if (!previous || previous !== proof) return;
  proof = null;
  window.dispatchEvent(new Event('session-expired'));
}

export function clearSession() {
  proof = null;
  sessions?.postMessage('signed-out');
}

export async function sessionFetch(path: string, options: RequestInit = {}) {
  const previous = proof;
  const headers = new Headers(options.headers);
  if (previous) headers.set('X-CSRF-Token', previous);
  const response = await fetch('/api/v1' + path, {...options, credentials: 'same-origin', headers});
  if ((response.status === 401 && response.headers.has('WWW-Authenticate')) ||
      response.headers.has('X-Session-Changed')) {
    expireSession(previous);
  }
  return response;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiEnvelope<T>> {
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await sessionFetch(path, {...options, headers});
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`);
    }
    throw new Error('Unexpected non-JSON response from server.');
  }

  const payload = (await response.json()) as ApiEnvelope<T>;
  if (!response.ok || !payload.success) {
    const msg = payload?.error?.message || `Request failed (${response.status})`;
    throw new Error(msg);
  }
  if (path === '/auth/login' || path === '/auth/me') {
    proof = response.headers.get('X-CSRF-Token');
    if (!proof) throw new Error('Session setup failed. Please refresh the page.');
    if (path === '/auth/login') sessions?.postMessage('signed-in');
  }
  return payload;
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const response = await sessionFetch(path);
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error?.message || `Download failed (${response.status})`);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

// Follow server pagination so a bulk import cannot hide pending decisions.
export async function listAll<T>(path: string): Promise<ApiEnvelope<T[]>> {
  const result = await apiRequest<T[]>(path + '?page_size=100');
  for (let page = 2; result.data.length < Number(result.meta.total); page++) {
    const more = await apiRequest<T[]>(path + '?page_size=100&page=' + page);
    if (!more.data.length) break;
    result.data.push(...more.data);
  }
  return result;
}
