import { useEffect, useState } from 'react';
import type { Session } from './session';
import { loadPrivateImage, privateImageOf, type LoadedPrivateImage, type PrivateImage, type PrivateImageIo } from './private-image-load';

export type { PrivateImage } from './private-image-load';

const browserIo = (accessToken: string): PrivateImageIo => ({
  fetchBlob: url =>
    fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, cache: 'no-store' }).then(response => (response.ok ? response.blob() : null)),
  toObjectUrl: blob => URL.createObjectURL(blob),
  revoke: objectUrl => URL.revokeObjectURL(objectUrl),
});

/** Une photo privée exige le jeton Discord : chargée en `fetch`, montrée par une URL `blob:` locale, libérée au démontage. */
export function usePrivateImage(session: Session, url: string | null): PrivateImage {
  const [loaded, setLoaded] = useState<LoadedPrivateImage | null>(null);
  useEffect(() => {
    if (!url) return;
    if (session.mode === 'preview') return setLoaded({ url, src: url });
    return loadPrivateImage(browserIo(session.accessToken), url, setLoaded);
  }, [session, url]);
  return privateImageOf(url, loaded);
}
