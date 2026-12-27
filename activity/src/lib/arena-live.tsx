import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { ActivityFeatures } from '../../../src/features/activity/activity.types';
import type { ArenaSpotlight } from '../../../src/features/arena/arena.types';
import { fetchArenaSpotlight } from './arena-api';
import { arenaDisciplineIds } from './arena-disciplines';
import type { Session } from './session';

const REFRESH_MS = 5 * 60_000;

export interface ArenaSpotlights {
  spotlights: ArenaSpotlight[];
  refresh: () => void;
}

/** Les éditions annoncées ou en cours, une par discipline : l’entrée Arène du menu et l’encart de l’Accueil n’apparaissent qu’avec elles. */
export function useArenaSpotlightsLoader(session: Session | null, features: ActivityFeatures): ArenaSpotlights {
  const [spotlights, setSpotlights] = useState<ArenaSpotlight[]>([]);
  const [version, setVersion] = useState(0);
  const disciplines = arenaDisciplineIds(features).join(',');
  const refresh = useCallback(() => setVersion(current => current + 1), []);

  useEffect(() => {
    if (!session || !disciplines) {
      setSpotlights([]);
      return;
    }
    let cancelled = false;
    const load = () =>
      Promise.all(disciplines.split(',').map(discipline => fetchArenaSpotlight(session, discipline).catch(() => null))).then(found => {
        if (!cancelled) setSpotlights(found.filter((spotlight): spotlight is ArenaSpotlight => spotlight !== null));
      });
    void load();
    const timer = window.setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [session, disciplines, version]);

  return { spotlights, refresh };
}

const ArenaSpotlightsContext = createContext<ArenaSpotlights>({ spotlights: [], refresh: () => undefined });

export const ArenaSpotlightsProvider = ArenaSpotlightsContext.Provider;

export const useArenaSpotlights = () => useContext(ArenaSpotlightsContext);
