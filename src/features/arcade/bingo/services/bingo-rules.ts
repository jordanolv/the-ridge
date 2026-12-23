import { toParisDayYMD } from '../../../../shared/time/day-split';
import { BINGO_DEFAULT_COOLDOWN_SECONDS, BINGO_MAX_COOLDOWN_SECONDS, BINGO_NUMBER_MAX, BINGO_NUMBER_MIN } from '../constants/bingo.constants';

export type BingoRejection = 'out-of-range' | 'already-played' | 'not-your-turn' | 'cooldown';

export interface BingoTurnState {
  activeGuesses?: number[];
  activeLastGuesserId?: string;
  activeCooldownUntil?: Map<string, Date>;
}

export interface BingoLiveState {
  activeThreadId?: string;
  activeTarget?: number;
  activeStartedAt?: Date;
  activeWinnerId?: string;
}

/** Une partie de la veille attend son expiration de minuit : le salon vient d'être vidé, rien ne doit y reparaître. */
export function isPlayable(state: BingoLiveState | null | undefined, now: Date): boolean {
  if (!state?.activeThreadId || !state.activeTarget || state.activeWinnerId) return false;
  return !state.activeStartedAt || toParisDayYMD(new Date(state.activeStartedAt)) === toParisDayYMD(now);
}

const NUMBER_ENTRY = /^[+-]?\d{1,9}$/;

const unix = (date: Date) => Math.floor(date.getTime() / 1000);

export function parseEntry(content: string): number | null {
  const trimmed = content.trim();
  return NUMBER_ENTRY.test(trimmed) ? Number(trimmed) : null;
}

export function isInRange(num: number): boolean {
  return num >= BINGO_NUMBER_MIN && num <= BINGO_NUMBER_MAX;
}

export function pickRemainingNumber(played: readonly number[], random: () => number = Math.random): number | null {
  const taken = new Set(played);
  const remaining: number[] = [];
  for (let n = BINGO_NUMBER_MIN; n <= BINGO_NUMBER_MAX; n++) if (!taken.has(n)) remaining.push(n);
  return remaining.length ? remaining[Math.floor(random() * remaining.length)] : null;
}

export function cooldownOf(state: BingoTurnState, userId: string, now: Date): Date | null {
  const until = state.activeCooldownUntil?.get(userId);
  return until && new Date(until).getTime() > now.getTime() ? new Date(until) : null;
}

export function rejectionOf(state: BingoTurnState, userId: string, num: number, now: Date): BingoRejection | null {
  if (!isInRange(num)) return 'out-of-range';
  if (state.activeGuesses?.includes(num)) return 'already-played';
  if (state.activeLastGuesserId === userId) return 'not-your-turn';
  if (cooldownOf(state, userId, now)) return 'cooldown';
  return null;
}

export function turnBlocker(state: BingoTurnState, userId: string, now: Date): BingoRejection | null {
  if (state.activeLastGuesserId === userId) return 'not-your-turn';
  if (cooldownOf(state, userId, now)) return 'cooldown';
  return null;
}

export function rejectionText(rejection: BingoRejection, num: number, cooldownUntil: Date | null): string {
  switch (rejection) {
    case 'out-of-range':
      return `🔢 Un nombre entre **${BINGO_NUMBER_MIN}** et **${BINGO_NUMBER_MAX}**, sans pénalité : réessaie !`;
    case 'already-played':
      return `🔁 Le **${num}** est déjà sorti, choisis-en un autre (sans pénalité).`;
    case 'not-your-turn':
      return '⏸️ Pas deux coups d’affilée : laisse un autre joueur tenter sa chance.';
    case 'cooldown':
      return cooldownUntil ? `⏳ Prochain coup <t:${unix(cooldownUntil)}:R>.` : '⏳ Ton prochain coup arrive, patiente un instant.';
  }
}

export function formatCooldown(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
}

export function isValidCooldown(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= BINGO_MAX_COOLDOWN_SECONDS;
}

export function cooldownSecondsOf(configured: unknown): number {
  return isValidCooldown(configured) ? configured : BINGO_DEFAULT_COOLDOWN_SECONDS;
}
