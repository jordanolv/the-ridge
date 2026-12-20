import { useEffect, useState } from 'react';

const STORAGE_KEY = 'theridge:activity:seen-version';
const listeners = new Set<() => void>();

export function getSeenVersion(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markVersionSeen(version: string | null): void {
  if (!version) return;
  try {
    if (window.localStorage.getItem(STORAGE_KEY) === version) return;
    window.localStorage.setItem(STORAGE_KEY, version);
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}

export function useHasUnreadChangelog(latestVersion: string | null): boolean {
  const [seen, setSeen] = useState<string | null>(() => getSeenVersion());

  useEffect(() => {
    const sync = () => setSeen(getSeenVersion());
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return Boolean(latestVersion && seen !== latestVersion);
}
