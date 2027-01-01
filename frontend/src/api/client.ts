import type { ApiEnvelope } from '../types/api';

const TOKEN_KEY = 'vidya_setu_token';

export function getStoredToken(): string | null {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
  } else {
    sessionStorage.removeItem(TOKEN_KEY);
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiEnvelope<T>> {
  const token = getStoredToken();
  const headers = new Headers(options.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
  });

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
  return payload;
}

export async function downloadFile(path: string, filename: string): Promise<void> {
  const token = getStoredToken();
  const response = await fetch(`/api/v1${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!response.ok) {
    throw new Error(`Download failed (${response.status})`);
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
