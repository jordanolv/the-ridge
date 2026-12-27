import { useEffect, useState } from 'react';
import type { ActivityFeatures } from '../../../src/features/activity/activity.types';
import type { ArenaSpotlight } from '../../../src/features/arena/arena.types';
import { fetchArenaSpotlight } from './arena-api';
import { arenaDisciplineIds } from './arena-disciplines';
import type { Session } from './session';

const REFRESH_MS = 5 * 60_000;

/** Les éditions annoncées ou en cours, une par discipline : l’entrée Arène du menu n’apparaît qu’avec elles. */
export function useArenaSpotlights(session: Session | null, features: ActivityFeatures): ArenaSpotlight[] {
  const [spotlights, setSpotlights] = useState<ArenaSpotlight[]>([]);
  const disciplines = arenaDisciplineIds(features).join(',');

  useEffect(() => {
    if (!session || !disciplines) {
      setSpotlights([]);
      return;
    }
    let cancelled = false;
    const refresh = () =>
      Promise.all(disciplines.split(',').map(discipline => fetchArenaSpotlight(session, discipline).catch(() => null))).then(found => {
        if (!cancelled) setSpotlights(found.filter((spotlight): spotlight is ArenaSpotlight => spotlight !== null));
      });
    void refresh();
    const timer = window.setInterval(refresh, REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [session, disciplines]);

  return spotlights;
}
