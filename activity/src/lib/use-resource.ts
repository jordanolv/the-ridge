import { useCallback, useEffect, useRef, useState } from 'react';

export type Resource<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };

/**
 * Charge les données d'une section ; `reload` relance le chargement sans repasser par l'état vide.
 * Seule la dernière requête compte : une réponse plus lente arrivée après coup est ignorée.
 */
export function useResource<T>(load: () => Promise<T>) {
  const [resource, setResource] = useState<Resource<T>>({ status: 'loading' });
  const [pending, setPending] = useState(true);
  const latest = useRef(0);

  const reload = useCallback(() => {
    const request = ++latest.current;
    const isLatest = () => request === latest.current;
    setPending(true);
    load()
      .then(data => {
        if (isLatest()) setResource({ status: 'ready', data });
      })
      .catch(error => {
        console.error(error);
        if (isLatest()) setResource(current => (current.status === 'ready' ? current : { status: 'error' }));
      })
      .finally(() => {
        if (isLatest()) setPending(false);
      });
  }, [load]);

  useEffect(reload, [reload]);

  return { resource, reload, pending };
}
