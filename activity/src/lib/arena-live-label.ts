import type { ArenaSpotlight } from '../../../src/features/arena/arena.types';

const LABELS: Record<ArenaSpotlight['status'], string> = {
  running: 'Tournoi en cours',
  registration: 'Inscriptions ouvertes',
  awards: 'Remise des prix',
};

const PRIORITY: readonly ArenaSpotlight['status'][] = ['running', 'registration', 'awards'];

export function hasArenaSpotlight(spotlights: readonly { discipline: Pick<ArenaSpotlight['discipline'], 'id'> }[], discipline?: string): boolean {
  return discipline ? spotlights.some(spotlight => spotlight.discipline.id === discipline) : spotlights.length > 0;
}

export function arenaLiveLabel(spotlights: readonly Pick<ArenaSpotlight, 'status'>[]): string | null {
  const status = PRIORITY.find(candidate => spotlights.some(spotlight => spotlight.status === candidate));
  return status ? LABELS[status] : null;
}
