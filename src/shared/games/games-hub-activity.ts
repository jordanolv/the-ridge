import { AvalancheRepository } from '../../features/arcade/avalanche/repositories/avalanche.repository';
import type { AvalancheState } from '../../features/arcade/avalanche/models/avalanche-state.model';
import { BINGO_NUMBER_MAX, BINGO_NUMBER_MIN } from '../../features/arcade/bingo/constants/bingo.constants';
import type { BingoState } from '../../features/arcade/bingo/models/bingo-state.model';
import { BingoRepository } from '../../features/arcade/bingo/repositories/bingo.repository';
import type { EnigmeState } from '../../features/arcade/enigme/models/enigme-state.model';
import { EnigmeRepository } from '../../features/arcade/enigme/repositories/enigme.repository';
import type { JustePrixState } from '../../features/arcade/juste-prix/models/juste-prix-state.model';
import { JustePrixRepository } from '../../features/arcade/juste-prix/repositories/juste-prix.repository';
import type { HubActivity, HubLiveGame, HubUpcomingGame } from '../../features/games-hub/games-hub.types';
import { toParisDayYMD } from '../time/day-split';

type Maybe<T> = Partial<T> | null | undefined;

export interface HubGameStates {
  bingo: Maybe<BingoState>;
  justePrix: Maybe<JustePrixState>;
  avalanche: Maybe<AvalancheState>;
  enigme: Maybe<EnigmeState>;
}

function avalancheLive(state: Partial<AvalancheState>): HubLiveGame {
  const numbers = Object.values(state.players ?? {});
  if (!state.eliminationTimes?.length) return { game: 'avalanche', phase: 'registration', players: numbers.length };
  const eliminated = new Set(state.eliminatedNumbers ?? []);
  return { game: 'avalanche', phase: 'elimination', players: numbers.length, survivors: numbers.filter(n => !eliminated.has(n)).length };
}

function liveGames(states: HubGameStates): HubLiveGame[] {
  const { bingo, justePrix, avalanche, enigme } = states;
  const live: HubLiveGame[] = [];
  if (bingo?.activeThreadId) {
    live.push({ game: 'bingo', played: new Set(bingo.activeGuesses ?? []).size, total: BINGO_NUMBER_MAX - BINGO_NUMBER_MIN + 1 });
  }
  if (justePrix?.activeThreadId) live.push({ game: 'justePrix', players: Object.keys(justePrix.guesses ?? {}).length });
  if (avalanche?.activeThreadId) live.push(avalancheLive(avalanche));
  if (enigme?.activeThreadId) live.push({ game: 'enigme', solvers: enigme.solvers?.length ?? 0 });
  return live;
}

function upcomingGames(states: HubGameStates, now: Date): HubUpcomingGame[] {
  const today = toParisDayYMD(now);
  const later = (at: Date | null | undefined): at is Date => Boolean(at && at.getTime() > now.getTime() && toParisDayYMD(at) === today);
  const upcoming: HubUpcomingGame[] = [];
  for (const game of ['bingo', 'justePrix', 'enigme'] as const) {
    const state = states[game];
    const at = state?.nextSpawnAt ? new Date(state.nextSpawnAt) : null;
    if (!state?.activeThreadId && later(at)) upcoming.push({ game, at });
  }
  return upcoming;
}

export function hubActivityFrom(states: HubGameStates, now: Date): HubActivity {
  return { live: liveGames(states), upcoming: upcomingGames(states, now) };
}

export async function readHubActivity(now = new Date()): Promise<HubActivity> {
  const [bingo, justePrix, avalanche, enigme] = await Promise.all([
    BingoRepository.get(),
    JustePrixRepository.get(),
    AvalancheRepository.get(),
    EnigmeRepository.get(),
  ]);
  return hubActivityFrom({ bingo, justePrix, avalanche, enigme }, now);
}
