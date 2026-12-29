import { useEffect, useState } from 'react';
import type { Session } from './session';

/** Une photo privée exige le jeton Discord : chargée en `fetch`, montrée par une URL `blob:` locale, libérée au démontage. */
export function usePrivateImage(session: Session, url: string | null): string | null {
  const [source, setSource] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return setSource(null);
    if (session.mode === 'preview') return setSource(url);
    let objectUrl: string | null = null;
    let cancelled = false;
    void fetch(url, { headers: { Authorization: `Bearer ${session.accessToken}` }, cache: 'no-store' })
      .then(response => (response.ok ? response.blob() : null))
      .then(blob => {
        if (!blob || cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setSource(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [session, url]);
  return source;
}
