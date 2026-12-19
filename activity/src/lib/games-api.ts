import type { GamesSummary } from '../../../src/features/activity/games.types';
import { SAMPLE_GAMES } from './games-sample';
import { getJson } from './http';
import type { Session } from './session';

export async function fetchGames(session: Session): Promise<GamesSummary> {
  if (session.mode === 'preview') return SAMPLE_GAMES;
  return getJson<GamesSummary>('/api/activity/games', session.accessToken);
}
