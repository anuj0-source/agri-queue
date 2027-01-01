import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

function readStorage<T>(storage: Storage, key: string): { found: boolean; value?: T } {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return { found: false };
    return { found: true, value: JSON.parse(raw) as T };
  } catch {
    return { found: false };
  }
}

function writeStorage(storage: Storage, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode restrictions gracefully.
  }
}

function removeStorage(storage: Storage, key: string) {
  try {
    storage.removeItem(key);
  } catch {
    // Ignore storage restrictions.
  }
}

/**
 * Persists UI navigation or open-modal state in sessionStorage so a page
 * refresh restores the exact screen and open modal without leaking across sessions.
 */
export function useSessionState<T>(key: string, initialValue: T) {
  const [state, setState] = useState<T>(() => {
    const saved = readStorage<T>(sessionStorage, key);
    return saved.found && saved.value !== undefined ? saved.value : initialValue;
  });

  useEffect(() => {
    writeStorage(sessionStorage, key, state);
  }, [key, state]);

  return [state, setState] as const;
}

/**
 * Persists lightweight state in localStorage across page reloads and restarts.
 */
export function useLocalState<T>(key: string, initialValue: T) {
  const [state, setState] = useState<T>(() => {
    const saved = readStorage<T>(localStorage, key);
    return saved.found && saved.value !== undefined ? saved.value : initialValue;
  });

  useEffect(() => {
    if (state === null || state === undefined) {
      removeStorage(localStorage, key);
    } else {
      writeStorage(localStorage, key, state);
    }
  }, [key, state]);

  return [state, setState] as const;
}

interface DraftOptions<T extends Record<string, unknown>> {
  /** Keys that should never be written to localStorage (e.g. passwords). */
  excludeKeys?: Array<keyof T>;
  /** Keys ignored when checking if the user has typed meaningful draft changes. */
  ignoreDirtyKeys?: Array<keyof T>;
}

/**
 * Persists form state in localStorage across page refreshes, detects dirty drafts,
 * and provides a one-click reset back to clean defaults.
 */
export function usePersistedDraft<T extends Record<string, unknown>>(
  key: string,
  defaults: T,
  options: DraftOptions<T> = {}
) {
  const defaultsRef = useRef(defaults);
  useEffect(() => {
    defaultsRef.current = defaults;
  });

  const excludeKey = (options.excludeKeys ?? []).join(',');
  const ignoreKey = (options.ignoreDirtyKeys ?? []).join(',');

  const [hadInitialDraft, setHadInitialDraft] = useState<boolean>(() => {
    return readStorage<Partial<T>>(localStorage, key).found;
  });

  const [value, setValue] = useState<T>(() => {
    const saved = readStorage<Partial<T>>(localStorage, key);
    if (!saved.found || !saved.value || typeof saved.value !== 'object') {
      return defaults;
    }
    return { ...defaults, ...saved.value };
  });

  const isDirty = useMemo(() => {
    const ignored = new Set(ignoreKey ? ignoreKey.split(',') : []);
    return Object.keys(defaults).some((k) => {
      if (ignored.has(k)) return false;
      return !Object.is(value[k], defaults[k]);
    });
  }, [value, defaults, ignoreKey]);

  useEffect(() => {
    const excluded = new Set(excludeKey ? excludeKey.split(',') : []);
    if (!isDirty) {
      removeStorage(localStorage, key);
      return;
    }
    const payload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (!excluded.has(k)) payload[k] = v;
    }
    writeStorage(localStorage, key, payload);
  }, [key, value, isDirty, excludeKey]);

  const clearDraft = useCallback((nextValues?: T) => {
    removeStorage(localStorage, key);
    setHadInitialDraft(false);
    setValue(nextValues ?? defaultsRef.current);
  }, [key]);

  return {
    value,
    setValue,
    isDirty,
    hasStoredDraft: hadInitialDraft || isDirty,
    clearDraft,
  };
}
