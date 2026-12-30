import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MemberPhotosView } from '../../../src/features/member-photos/member-photos.types';
import { memberPhotosApi, type MemberPhotosApi } from './member-photos-api';
import { needsPhotosReminder } from './my-photos-reminder';
import type { Session } from './session';
import type { Resource } from './resource';

interface MyPhotosContextValue {
  api: MemberPhotosApi;
  resource: Resource<MemberPhotosView>;
  /** Vrai seulement une fois la réponse reçue : ni pendant le chargement, ni après une erreur. */
  reminder: boolean;
  update: (view: MemberPhotosView) => void;
  reload: () => void;
  /** Relit en gardant l'affichage actuel ; sans effet si la dernière lecture est encore en route. */
  refresh: () => void;
}

const MyPhotosContext = createContext<MyPhotosContextValue | null>(null);

/** Une seule lecture des photos pour la pastille du haut et la page Mes photos : un envoi masque la pastille sans attendre. */
export function MyPhotosProvider({ session, children }: { session: Session; children: ReactNode }) {
  const api = useMemo(() => memberPhotosApi(session), [session]);
  const [resource, setResource] = useState<Resource<MemberPhotosView>>({ status: 'loading' });
  const latest = useRef(0);
  const pending = useRef(0);

  const reload = useCallback(() => {
    const request = ++latest.current;
    pending.current = request;
    const settle = () => {
      if (pending.current === request) pending.current = 0;
    };
    api.view().then(
      data => {
        settle();
        if (request === latest.current) setResource({ status: 'ready', data });
      },
      error => {
        settle();
        console.error(error);
        if (request === latest.current) setResource(current => (current.status === 'ready' ? current : { status: 'error' }));
      },
    );
  }, [api]);

  const refresh = useCallback(() => {
    if (pending.current !== latest.current) reload();
  }, [reload]);

  const update = useCallback((data: MemberPhotosView) => {
    latest.current += 1;
    setResource({ status: 'ready', data });
  }, []);

  useEffect(reload, [reload]);

  const value = useMemo(() => ({ api, resource, reminder: needsPhotosReminder(resource), update, reload, refresh }), [api, resource, update, reload, refresh]);
  return <MyPhotosContext.Provider value={value}>{children}</MyPhotosContext.Provider>;
}

export function useMyPhotos(): MyPhotosContextValue {
  const value = useContext(MyPhotosContext);
  if (!value) throw new Error('useMyPhotos hors de MyPhotosProvider');
  return value;
}
