import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MemberPhotosView } from '../../../src/features/member-photos/member-photos.types';
import { memberPhotosApi, type MemberPhotosApi } from './member-photos-api';
import { needsPhotosReminder } from './my-photos-reminder';
import type { Session } from './session';
import type { Resource } from './use-resource';

interface MyPhotosContextValue {
  api: MemberPhotosApi;
  resource: Resource<MemberPhotosView>;
  /** Vrai seulement une fois la réponse reçue : ni pendant le chargement, ni après une erreur. */
  reminder: boolean;
  update: (view: MemberPhotosView) => void;
  reload: () => void;
}

const MyPhotosContext = createContext<MyPhotosContextValue | null>(null);

/** Une seule lecture des photos pour la pastille du haut et la page Mes photos : un envoi masque la pastille sans attendre. */
export function MyPhotosProvider({ session, children }: { session: Session; children: ReactNode }) {
  const api = useMemo(() => memberPhotosApi(session), [session]);
  const [resource, setResource] = useState<Resource<MemberPhotosView>>({ status: 'loading' });
  const latest = useRef(0);

  const reload = useCallback(() => {
    const request = ++latest.current;
    api.view().then(
      data => request === latest.current && setResource({ status: 'ready', data }),
      error => {
        console.error(error);
        if (request === latest.current) setResource(current => (current.status === 'ready' ? current : { status: 'error' }));
      },
    );
  }, [api]);

  const update = useCallback((data: MemberPhotosView) => {
    latest.current += 1;
    setResource({ status: 'ready', data });
  }, []);

  useEffect(reload, [reload]);

  const value = useMemo(() => ({ api, resource, reminder: needsPhotosReminder(resource), update, reload }), [api, resource, update, reload]);
  return <MyPhotosContext.Provider value={value}>{children}</MyPhotosContext.Provider>;
}

export function useMyPhotos(): MyPhotosContextValue {
  const value = useContext(MyPhotosContext);
  if (!value) throw new Error('useMyPhotos hors de MyPhotosProvider');
  return value;
}
