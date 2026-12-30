export type PrivateImage = { status: 'empty' } | { status: 'loading' } | { status: 'ready'; src: string } | { status: 'error' };

export interface LoadedPrivateImage {
  url: string;
  src: string | null;
}

export interface PrivateImageIo {
  fetchBlob(url: string): Promise<Blob | null>;
  toObjectUrl(blob: Blob): string;
  revoke(objectUrl: string): void;
}

/** Rend le résultat de `url` à `done`, sauf si l'annulation est passée avant : une réponse tardive n'écrase jamais une URL plus récente. */
export function loadPrivateImage(io: PrivateImageIo, url: string, done: (loaded: LoadedPrivateImage) => void): () => void {
  let objectUrl: string | null = null;
  let cancelled = false;
  io.fetchBlob(url).then(
    blob => {
      if (cancelled) return;
      objectUrl = blob ? io.toObjectUrl(blob) : null;
      done({ url, src: objectUrl });
    },
    () => {
      if (!cancelled) done({ url, src: null });
    },
  );
  return () => {
    cancelled = true;
    if (objectUrl) io.revoke(objectUrl);
  };
}

/** Une image chargée pour une autre URL n'est jamais rendue : la photo périmée disparaît dès le rendu qui change l'URL. */
export function privateImageOf(url: string | null, loaded: LoadedPrivateImage | null): PrivateImage {
  if (!url) return { status: 'empty' };
  if (loaded?.url !== url) return { status: 'loading' };
  return loaded.src ? { status: 'ready', src: loaded.src } : { status: 'error' };
}
